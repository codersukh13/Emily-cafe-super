import crypto from 'crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission } from '../organization/branch-access';
import { verifyBranchManagerPin } from '../organization/org.service';
import { deductInventoryForOrder, reverseInventoryForOrder } from '../recipes/recipes.service';
import { logAudit } from '../audit/audit.service';
import { sendSms, sendWhatsApp } from '../../utils/mailer';

function roundCurrency(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

async function generateInvoiceNumber(connection: PoolConnection, branchId: string): Promise<string> {
  const [branches] = await connection.query<RowDataPacket[]>(
    'SELECT code FROM branches WHERE id = ? LIMIT 1',
    [branchId],
  );
  const branchCode = branches[0]?.code ? String(branches[0].code).toUpperCase() : 'BR';
  const [countRows] = await connection.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS total FROM orders WHERE branch_id = ? AND invoice_number IS NOT NULL FOR UPDATE',
    [branchId],
  );
  const nextSeq = Number(countRows[0]?.total ?? 0) + 1;
  const year = new Date().getFullYear();
  const seqFormatted = String(nextSeq).padStart(4, '0');
  return `INV-${branchCode}-${year}-${seqFormatted}`;
}

export interface PaymentInput {
  method: 'CASH' | 'CARD' | 'UPI' | 'OTHER';
  amount: number;
  providerRef?: string | null;
  idempotencyKey?: string | null;
}

export async function recordOrderPayments(
  userId: string,
  orderId: string,
  payments: PaymentInput[],
  redeemPoints = 0,
) {
  if ((!payments || payments.length === 0) && redeemPoints <= 0) {
    throw new AppError(400, 'At least one payment entry or loyalty redemption is required');
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [orders] = await connection.query<RowDataPacket[]>(
      `SELECT o.id, o.restaurant_id AS restaurantId, o.branch_id AS branchId,
              o.table_id AS tableId, o.customer_id AS customerId,
              o.customer_phone AS customerPhone, o.customer_name AS customerName,
              o.order_number AS orderNumber, o.order_type AS orderType,
              o.status, o.grand_total AS grandTotal, o.payment_status AS paymentStatus,
              o.invoice_number AS invoiceNumber, b.name AS branchName
         FROM orders o
         JOIN branches b ON b.id = o.branch_id
        WHERE o.id = ?
        FOR UPDATE`,
      [orderId],
    );
    const order = orders[0];
    if (!order) throw new AppError(404, 'Order not found');

    const access = await requireBranchPermission(userId, order.branchId, 'orders.manage');
    if (access.role === 'WAITER') {
      throw new AppError(403, 'Forbidden: Waiters cannot collect payments');
    }

    if (order.status === 'CANCELLED') {
      throw new AppError(409, 'Cannot collect payment for a cancelled order');
    }
    if (order.paymentStatus === 'PAID') {
      throw new AppError(409, 'This order is already fully paid');
    }

    const [existingPayments] = await connection.query<RowDataPacket[]>(
      `SELECT COALESCE(SUM(amount), 0) AS totalPaid
         FROM order_payments
        WHERE order_id = ? AND status = 'COMPLETED'
        FOR UPDATE`,
      [orderId],
    );
    const prevPaid = Number(existingPayments[0]?.totalPaid ?? 0);
    const grandTotal = Number(order.grandTotal);
    const balanceDue = roundCurrency(grandTotal - prevPaid);

    let newPaymentSum = 0;
    const paymentRecords: Array<{
      id: string;
      orderId: string;
      branchId: string;
      method: string;
      amount: number;
      status: string;
      providerRef: string | null;
      idempotencyKey: string | null;
    }> = [];

    for (const p of payments) {
      const amount = roundCurrency(p.amount);
      if (amount <= 0) {
        throw new AppError(400, 'Payment amount must be greater than zero');
      }

      if (p.idempotencyKey) {
        const [dupKey] = await connection.query<RowDataPacket[]>(
          'SELECT id FROM order_payments WHERE idempotency_key = ? LIMIT 1',
          [p.idempotencyKey],
        );
        if (dupKey.length > 0) {
          throw new AppError(409, `Payment with idempotency key ${p.idempotencyKey} has already been processed`);
        }
      }

      newPaymentSum += amount;
      paymentRecords.push({
        id: crypto.randomUUID(),
        orderId,
        branchId: order.branchId,
        method: p.method,
        amount,
        status: 'COMPLETED',
        providerRef: p.providerRef?.trim() || null,
        idempotencyKey: p.idempotencyKey?.trim() || null,
      });
    }

    newPaymentSum = roundCurrency(newPaymentSum);

    let redeemedPointsApplied = 0;
    if (redeemPoints > 0) {
      if (!order.customerId) {
        throw new AppError(400, 'Attach a customer to the order to redeem loyalty points');
      }
      const [walletRows] = await connection.query<RowDataPacket[]>(
        'SELECT points_balance AS pointsBalance FROM loyalty_wallets WHERE customer_id = ? FOR UPDATE',
        [order.customerId],
      );
      const balance = Number(walletRows[0]?.pointsBalance ?? 0);
      if (balance < redeemPoints) {
        throw new AppError(400, `Insufficient loyalty points (available: ${balance})`);
      }
      redeemedPointsApplied = Math.min(redeemPoints, Math.max(0, roundCurrency(grandTotal - prevPaid - newPaymentSum)));
      if (redeemedPointsApplied > 0) {
        await connection.query(
          'UPDATE loyalty_wallets SET points_balance = points_balance - ? WHERE customer_id = ?',
          [redeemedPointsApplied, order.customerId],
        );
        await connection.query(
          `INSERT INTO loyalty_transactions (id, customer_id, order_id, type, points) VALUES (?, ?, ?, 'REDEEM', ?)`,
          [crypto.randomUUID(), order.customerId, orderId, redeemedPointsApplied],
        );
        const redeemPayId = crypto.randomUUID();
        await connection.query(
          `INSERT INTO order_payments (id, order_id, branch_id, method, amount, status, provider_ref, recorded_by_id)
           VALUES (?, ?, ?, 'OTHER', ?, 'COMPLETED', 'LOYALTY_POINTS', ?)`,
          [redeemPayId, orderId, order.branchId, redeemedPointsApplied, userId],
        );
        newPaymentSum = roundCurrency(newPaymentSum + redeemedPointsApplied);
      }
    }

    const totalPaidAfter = roundCurrency(prevPaid + newPaymentSum);

    for (const record of paymentRecords) {
      await connection.query(
        `INSERT INTO order_payments (
           id, order_id, branch_id, method, amount, status, provider_ref, idempotency_key, recorded_by_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.orderId,
          record.branchId,
          record.method,
          record.amount,
          record.status,
          record.providerRef,
          record.idempotencyKey,
          userId,
        ],
      );
    }

    const isFullyPaid = totalPaidAfter >= grandTotal;
    const newPaymentStatus = isFullyPaid ? 'PAID' : (totalPaidAfter > 0 ? 'PARTIAL' : 'UNPAID');

    let invoiceNumber = order.invoiceNumber;
    if (isFullyPaid && !invoiceNumber) {
      invoiceNumber = await generateInvoiceNumber(connection, order.branchId);
    }

    await connection.query(
      `UPDATE orders
          SET payment_status = ?,
              invoice_number = ?,
              status = CASE WHEN ? = 'PAID' AND status IN ('DRAFT', 'CONFIRMED', 'PENDING', 'KOT_SENT', 'PREPARING', 'READY', 'SERVED') THEN 'COMPLETED' ELSE status END
        WHERE id = ?`,
      [newPaymentStatus, invoiceNumber, newPaymentStatus, orderId],
    );

    // If order was marked COMPLETED due to full payment, ensure stock is deducted and loyalty points earned
    let pointsEarned = 0;
    if (isFullyPaid) {
      await deductInventoryForOrder(connection, orderId, userId);
      if (order.customerId) {
        pointsEarned = Math.floor(grandTotal / 100);
        if (pointsEarned > 0) {
          await connection.query(
            `INSERT INTO loyalty_wallets (customer_id, restaurant_id, points_balance)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE points_balance = points_balance + VALUES(points_balance)`,
            [order.customerId, order.restaurantId, pointsEarned],
          );
          await connection.query(
            `INSERT INTO loyalty_transactions (id, customer_id, order_id, type, points)
             VALUES (?, ?, ?, 'EARN', ?)`,
            [crypto.randomUUID(), order.customerId, orderId, pointsEarned],
          );
        }
      }
    }

    if (isFullyPaid && order.tableId) {
      const [otherOpenOrders] = await connection.query<RowDataPacket[]>(
        `SELECT id FROM orders
          WHERE table_id = ? AND id <> ? AND status NOT IN ('COMPLETED', 'CANCELLED') AND payment_status <> 'PAID'
          LIMIT 1`,
        [order.tableId, orderId],
      );
      if (otherOpenOrders.length === 0) {
        await connection.query(
          `UPDATE restaurant_tables SET status = 'cleaning' WHERE id = ? AND status IN ('occupied', 'reserved', 'available')`,
          [order.tableId],
        );
      }
    }

    await connection.commit();

    if (isFullyPaid && order.customerPhone) {
      const eBillText = `Thank you for visiting ${order.branchName || 'Emily Cafe'}! Order #${order.orderNumber} (${invoiceNumber || 'Paid'}) | Total: ₹${grandTotal.toFixed(2)} | Status: PAID.`;
      void Promise.allSettled([
        sendWhatsApp(order.customerPhone, eBillText),
        sendSms(order.customerPhone, eBillText),
      ]);
    }

    await logAudit({
      actorUserId: userId,
      branchId: order.branchId,
      module: 'BILLING',
      action: 'COLLECT_PAYMENT',
      recordId: orderId,
      oldValue: { prevPaid, paymentStatus: order.paymentStatus },
      newValue: { amountPaidThisTransaction: newPaymentSum, totalPaid: totalPaidAfter, paymentStatus: newPaymentStatus },
    });

    return {
      orderId,
      orderNumber: order.orderNumber,
      invoiceNumber,
      paymentStatus: newPaymentStatus,
      grandTotal,
      prevPaid,
      amountPaidThisTransaction: newPaymentSum,
      totalPaid: totalPaidAfter,
      balanceRemaining: Math.max(0, roundCurrency(grandTotal - totalPaidAfter)),
      pointsEarned,
      redeemedPointsApplied,
      payments: paymentRecords,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function refundOrderPayment(
  userId: string,
  orderId: string,
  input: { amount: number; reason?: string | null; method?: string | null; managerPin?: string | null },
) {
  const refundAmount = roundCurrency(input.amount);
  if (refundAmount <= 0) {
    throw new AppError(400, 'Refund amount must be greater than zero');
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [orders] = await connection.query<RowDataPacket[]>(
      `SELECT o.id, o.branch_id AS branchId, o.grand_total AS grandTotal,
              o.payment_status AS paymentStatus, o.invoice_number AS invoiceNumber
         FROM orders o
        WHERE o.id = ?
        FOR UPDATE`,
      [orderId],
    );
    const order = orders[0];
    if (!order) throw new AppError(404, 'Order not found');

    const access = await requireBranchPermission(userId, order.branchId, 'orders.manage');
    if (access.role === 'WAITER') {
      throw new AppError(403, 'Forbidden: Waiters cannot issue refunds');
    }
    if (access.role === 'CASHIER') {
      const approvedById = await verifyBranchManagerPin(order.branchId, input.managerPin);
      if (!approvedById) {
        throw new AppError(403, 'Valid Manager PIN is required for Cashier to issue a refund');
      }
    }

    const [existingPayments] = await connection.query<RowDataPacket[]>(
      `SELECT COALESCE(SUM(amount), 0) AS netPaid
         FROM order_payments
        WHERE order_id = ? AND status IN ('COMPLETED', 'REFUNDED')
        FOR UPDATE`,
      [orderId],
    );
    const netPaid = Number(existingPayments[0]?.netPaid ?? 0);
    if (refundAmount > netPaid) {
      throw new AppError(400, `Cannot refund ₹${refundAmount.toFixed(2)}; maximum refundable is ₹${netPaid.toFixed(2)}`);
    }

    const refundId = crypto.randomUUID();
    const refundMethod = input.method || 'OTHER';

    await connection.query(
      `INSERT INTO order_payments (
         id, order_id, branch_id, method, amount, status, provider_ref, recorded_by_id
       ) VALUES (?, ?, ?, ?, ?, 'REFUNDED', ?, ?)`,
      [
        refundId,
        orderId,
        order.branchId,
        refundMethod,
        -refundAmount,
        input.reason ? `Refund: ${input.reason}` : 'Refund',
        userId,
      ],
    );

    const netAfterRefund = roundCurrency(netPaid - refundAmount);
    let updatedPaymentStatus = order.paymentStatus;
    if (netAfterRefund <= 0) {
      updatedPaymentStatus = 'REFUNDED';
    } else if (netAfterRefund < Number(order.grandTotal)) {
      updatedPaymentStatus = 'PARTIAL';
    }

    await connection.query(
      'UPDATE orders SET payment_status = ? WHERE id = ?',
      [updatedPaymentStatus, orderId],
    );

    if (updatedPaymentStatus === 'REFUNDED') {
      await reverseInventoryForOrder(connection, orderId, userId);
    }

    await connection.commit();

    await logAudit({
      actorUserId: userId,
      branchId: order.branchId,
      module: 'BILLING',
      action: 'REFUND_PAYMENT',
      recordId: orderId,
      oldValue: { netPaid, paymentStatus: order.paymentStatus },
      newValue: { refundAmount, netPaidRemaining: netAfterRefund, paymentStatus: updatedPaymentStatus, reason: input.reason },
    });

    return {
      orderId,
      refundId,
      refundAmount,
      netPaidRemaining: netAfterRefund,
      paymentStatus: updatedPaymentStatus,
      reason: input.reason ?? null,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getOrderInvoice(userId: string, orderId: string) {
  const [orders] = await pool.query<RowDataPacket[]>(
    `SELECT o.id, o.restaurant_id AS restaurantId, o.branch_id AS branchId,
            o.table_id AS tableId, o.customer_id AS customerId, o.order_number AS orderNumber, o.invoice_number AS invoiceNumber,
            o.token_number AS tokenNumber,
            o.order_type AS orderType, o.status, o.payment_status AS paymentStatus,
            o.subtotal, o.tax_total AS taxTotal, o.discount_total AS discountTotal,
            o.service_charge AS serviceCharge, o.round_off AS roundOff, o.grand_total AS grandTotal,
            o.notes, o.customer_name AS customerName, o.customer_phone AS customerPhone,
            o.delivery_address AS deliveryAddress, o.created_at AS createdAt,
            r.name AS restaurantName, r.address AS restaurantAddress, r.gst_number AS restaurantGst,
            r.phone AS restaurantPhone, r.email AS restaurantEmail, r.logo_url AS restaurantLogo,
            b.name AS branchName, b.code AS branchCode, b.address AS branchAddress,
            b.city AS branchCity, b.state AS branchState, b.pincode AS branchPincode,
            b.phone AS branchPhone, b.email AS branchEmail, b.gst_number AS branchGst,
            b.upi_vpa AS branchUpiVpa,
            t.table_number AS tableNumber, da.name AS areaName,
            u.name AS createdByName
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       JOIN branches b ON b.id = o.branch_id
       LEFT JOIN restaurant_tables t ON t.id = o.table_id
       LEFT JOIN dining_areas da ON da.id = t.dining_area_id
       LEFT JOIN users u ON u.id = o.created_by_id
      WHERE o.id = ?
      LIMIT 1`,
    [orderId],
  );
  const order = orders[0];
  if (!order) throw new AppError(404, 'Order not found');

  const access = await requireBranchPermission(userId, order.branchId, 'orders.view');
  if (access.role === 'WAITER') {
    throw new AppError(403, 'Forbidden: Waiters cannot access billing invoices');
  }

  const [items] = await pool.query<RowDataPacket[]>(
    `SELECT oi.id, oi.menu_item_id AS menuItemId, oi.item_name_snapshot AS name,
            oi.unit_price AS unitPrice, oi.quantity, oi.line_total AS lineTotal,
            oi.instructions
       FROM order_items oi
      WHERE oi.order_id = ?
      ORDER BY oi.id ASC`,
    [orderId],
  );

  const itemIds = items.map((i) => i.id as string);
  const customizationsByItem = new Map<string, Array<{ name: string; type: string; priceDelta: number }>>();
  if (itemIds.length > 0) {
    const placeholders = itemIds.map(() => '?').join(',');
    const [custRows] = await pool.query<RowDataPacket[]>(
      `SELECT order_item_id AS orderItemId, name_snapshot AS name,
              customization_type AS type, price_delta_snapshot AS priceDelta
         FROM order_item_customizations
        WHERE order_item_id IN (${placeholders})
        ORDER BY id ASC`,
      itemIds,
    );
    for (const c of custRows) {
      const arr = customizationsByItem.get(c.orderItemId) ?? [];
      arr.push({ name: c.name, type: c.type, priceDelta: Number(c.priceDelta) });
      customizationsByItem.set(c.orderItemId, arr);
    }
  }

  const [taxes] = await pool.query<RowDataPacket[]>(
    `SELECT id, tax_name AS name, rate, amount
       FROM order_taxes
      WHERE order_id = ?
      ORDER BY id ASC`,
    [orderId],
  );

  const [discounts] = await pool.query<RowDataPacket[]>(
    `SELECT od.id, od.discount_type AS type, od.value, od.amount, od.reason, u.name AS appliedBy
       FROM order_discounts od
       LEFT JOIN users u ON u.id = od.applied_by_id
      WHERE od.order_id = ?
      ORDER BY od.id ASC`,
    [orderId],
  );

  const [payments] = await pool.query<RowDataPacket[]>(
    `SELECT p.id, p.method, p.amount, p.status, p.provider_ref AS providerRef,
            p.paid_at AS paidAt, u.name AS recordedBy
       FROM order_payments p
       LEFT JOIN users u ON u.id = p.recorded_by_id
      WHERE p.order_id = ?
      ORDER BY p.paid_at ASC`,
    [orderId],
  );

  const totalPaid = payments
    .filter((p) => p.status === 'COMPLETED')
    .reduce((sum, p) => sum + Number(p.amount), 0);
  const totalRefunded = payments
    .filter((p) => p.status === 'REFUNDED')
    .reduce((sum, p) => sum + Math.abs(Number(p.amount)), 0);
  const netPaid = roundCurrency(totalPaid - totalRefunded);
  const grandTotal = Number(order.grandTotal);
  const balanceDue = Math.max(0, roundCurrency(grandTotal - netPaid));

  return {
    restaurant: {
      id: order.restaurantId,
      name: order.restaurantName,
      address: order.restaurantAddress,
      gstNumber: order.restaurantGst || null,
      phone: order.restaurantPhone || null,
      email: order.restaurantEmail || null,
      logoUrl: order.restaurantLogo || null,
    },
    branch: {
      id: order.branchId,
      name: order.branchName,
      code: order.branchCode,
      address: order.branchAddress,
      city: order.branchCity || null,
      state: order.branchState || null,
      pincode: order.branchPincode || null,
      phone: order.branchPhone || null,
      email: order.branchEmail || null,
      gstNumber: order.branchGst || null,
      upiVpa: order.branchUpiVpa || null,
    },
    order: {
      id: order.id,
      customerId: order.customerId || null,
      orderNumber: order.orderNumber,
      invoiceNumber: order.invoiceNumber,
      tokenNumber: order.tokenNumber !== null && order.tokenNumber !== undefined ? Number(order.tokenNumber) : null,
      orderType: order.orderType,
      status: order.status,
      paymentStatus: order.paymentStatus,
      subtotal: Number(order.subtotal),
      taxTotal: Number(order.taxTotal),
      discountTotal: Number(order.discountTotal),
      serviceCharge: Number(order.serviceCharge),
      roundOff: Number(order.roundOff),
      grandTotal,
      totalPaid: netPaid,
      balanceDue,
      notes: order.notes,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      deliveryAddress: order.deliveryAddress,
      createdByName: order.createdByName,
      createdAt: order.createdAt,
    },
    table: order.tableId
      ? {
          id: order.tableId,
          tableNumber: order.tableNumber,
          areaName: order.areaName,
        }
      : null,
    items: items.map((i) => ({
      id: i.id,
      menuItemId: i.menuItemId,
      name: i.name,
      unitPrice: Number(i.unitPrice),
      quantity: Number(i.quantity),
      lineTotal: Number(i.lineTotal),
      instructions: i.instructions || null,
      customizations: customizationsByItem.get(i.id) ?? [],
    })),
    taxes: taxes.map((t) => ({
      id: t.id,
      name: t.name,
      rate: Number(t.rate),
      amount: Number(t.amount),
    })),
    discounts: discounts.map((d) => ({
      id: d.id,
      type: d.type,
      value: Number(d.value),
      amount: Number(d.amount),
      reason: d.reason,
      appliedBy: d.appliedBy,
    })),
    payments: payments.map((p) => ({
      id: p.id,
      method: p.method,
      amount: Number(p.amount),
      status: p.status,
      providerRef: p.providerRef,
      paidAt: p.paidAt,
      recordedBy: p.recordedBy,
    })),
  };
}

