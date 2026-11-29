import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import assert from 'assert';
import { pool } from '../config/db';
import { signAccessToken } from '../utils/tokens';

const BASE_URL = process.env.API_URL || 'http://127.0.0.1:4000/api';

async function request(urlPath: string, token?: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

async function applyMigration017() {
  const sqlPath = path.resolve(__dirname, '../../migrations/017_cashier_billing_shifts.sql');
  const raw = fs.readFileSync(sqlPath, 'utf8');
  const lines = raw
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n');
  const statements = lines
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  for (const stmt of statements) {
    await pool.query(stmt);
  }
  console.log('PASS: Applied migration 017_cashier_billing_shifts.sql');
}

async function main() {
  await applyMigration017();

  const [branchRows] = await pool.query<any[]>(
    `SELECT b.id AS branchId, b.restaurant_id AS restaurantId, r.owner_user_id AS ownerUserId,
            b.max_cashier_discount_pct AS maxPct, b.manager_pin AS origPin
       FROM branches b
       JOIN restaurants r ON r.id = b.restaurant_id
      WHERE b.status = 'active' AND r.status = 'active'
      ORDER BY (SELECT COUNT(*) FROM restaurant_tables t JOIN dining_areas da ON da.id = t.dining_area_id WHERE da.branch_id = b.id AND t.status = 'available') DESC
      LIMIT 1`,
  );
  assert(branchRows.length > 0, 'No active branch found');
  const { branchId, restaurantId, ownerUserId, origPin } = branchRows[0];

  const [itemRows] = await pool.query<any[]>(
    `SELECT id AS menuItemId FROM menu_items WHERE restaurant_id = ? AND status = 'active' LIMIT 1`,
    [restaurantId],
  );
  assert(itemRows.length > 0, 'No active menu item found');
  const { menuItemId } = itemRows[0];

  // Ensure 2 available tables exist for transfer/merge tests (use existing or create temp area/tables)
  const [availTables] = await pool.query<any[]>(
    `SELECT t.id FROM restaurant_tables t JOIN dining_areas da ON da.id = t.dining_area_id WHERE da.branch_id = ? AND t.status = 'available' LIMIT 2`,
    [branchId],
  );
  let tempAreaId: string | null = null;
  const tempTableIds: string[] = [];
  if (availTables.length < 2) {
    tempAreaId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO dining_areas (id, branch_id, name, sort_order, status) VALUES (?, ?, 'Verify Temp Area', 99, 'active')`,
      [tempAreaId, branchId],
    );
    for (let i = 0; i < 2; i++) {
      const tid = crypto.randomUUID();
      await pool.query(
        `INSERT INTO restaurant_tables (id, dining_area_id, table_number, capacity, status) VALUES (?, ?, ?, 4, 'available')`,
        [tid, tempAreaId, `VT${i + 1}`],
      );
      tempTableIds.push(tid);
    }
  }
  const table1Id = tempTableIds[0] ?? availTables[0].id;
  const table2Id = tempTableIds[1] ?? availTables[1].id;

  const cashierId = crypto.randomUUID();
  const cashierEmail = `verify-cashier-${cashierId.slice(0, 8)}@emily.local`;
  const createdOrderIds: string[] = [];
  let createdShiftId: string | null = null;

  try {
    await pool.query(`UPDATE branches SET manager_pin = '9988' WHERE id = ?`, [branchId]);
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role, is_active) VALUES (?, 'Test Cashier', ?, 'hash', 'STAFF', 1)`,
      [cashierId, cashierEmail],
    );
    await pool.query(
      `INSERT INTO branch_users (id, branch_id, user_id, role, assigned_by_id) VALUES (?, ?, ?, 'CASHIER', ?)`,
      [crypto.randomUUID(), branchId, cashierId, ownerUserId],
    );
    const cashierToken = signAccessToken({ sub: cashierId, email: cashierEmail, role: 'STAFF' });

    const [ownerRows] = await pool.query<any[]>('SELECT id, email, role FROM users WHERE id = ? LIMIT 1', [ownerUserId]);
    const ownerToken = signAccessToken({ sub: ownerRows[0].id, email: ownerRows[0].email, role: ownerRows[0].role });

    // 1. Cashier discount cap + Manager PIN override
    const overCapRes = await request('/orders/pos', cashierToken, {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        orderType: 'TAKEAWAY',
        items: [{ menuItemId, quantity: 1 }],
        discount: { type: 'PERCENT', value: 25 },
      }),
    });
    assert.strictEqual(overCapRes.status, 403, `Expected 403 for >10% cashier discount, got ${overCapRes.status}`);

    const pinOverrideRes = await request('/orders/pos', cashierToken, {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        orderType: 'TAKEAWAY',
        items: [{ menuItemId, quantity: 1 }],
        discount: { type: 'PERCENT', value: 25 },
        managerPin: '9988',
      }),
    });
    assert.strictEqual(pinOverrideRes.status, 201, `Expected 201 with Manager PIN, got ${pinOverrideRes.status}: ${JSON.stringify(pinOverrideRes.body)}`);
    createdOrderIds.push(pinOverrideRes.body.id);
    assert(pinOverrideRes.body.tokenNumber > 0, 'Expected daily tokenNumber on TAKEAWAY order');

    // 2. Public token feed
    const tokenFeed = await request(`/orders/tokens/${branchId}`);
    assert.strictEqual(tokenFeed.status, 200);
    assert(Array.isArray(tokenFeed.body.preparing) && Array.isArray(tokenFeed.body.ready));
    console.log('PASS: Cashier discount cap, Manager PIN override, TAKEAWAY token_number & public token feed verified');

    // 3. Dine-In payment sets table to 'cleaning' + sequential invoiceNumber
    const dineInRes = await request('/orders/pos', cashierToken, {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        orderType: 'DINE_IN',
        tableId: table1Id,
        items: [{ menuItemId, quantity: 2 }],
      }),
    });
    assert.strictEqual(dineInRes.status, 201);
    const dineInOrderId = dineInRes.body.id;
    createdOrderIds.push(dineInOrderId);
    const total = Number(dineInRes.body.grandTotal);
    const half = Math.floor(total / 2);

    // Transfer table1 -> table2, then pay
    const transferRes = await request(`/orders/${dineInOrderId}/transfer-table`, cashierToken, {
      method: 'POST',
      body: JSON.stringify({ targetTableId: table2Id }),
    });
    assert.strictEqual(transferRes.status, 200);

    const payRes = await request(`/orders/${dineInOrderId}/payments`, cashierToken, {
      method: 'POST',
      body: JSON.stringify({
        payments: [
          { method: 'CASH', amount: half },
          { method: 'UPI', amount: total - half },
        ],
      }),
    });
    assert.strictEqual(payRes.status, 201, `Expected 201 on split payment, got ${payRes.status}: ${JSON.stringify(payRes.body)}`);
    assert(payRes.body.invoiceNumber, 'Expected sequential GST invoiceNumber');

    const [tblAfterPay] = await pool.query<any[]>('SELECT status FROM restaurant_tables WHERE id = ?', [table2Id]);
    assert.strictEqual(tblAfterPay[0].status, 'cleaning', `Expected table status 'cleaning', got '${tblAfterPay[0].status}'`);
    console.log('PASS: Transfer table, split payment, GST invoice & table -> cleaning verified');

    // 4. Blind Cash Shift (if no shift currently open)
    const curBefore = await request(`/shifts/current?branchId=${branchId}`, cashierToken);
    assert.strictEqual(curBefore.status, 200);
    if (!curBefore.body.current) {
      const openRes = await request('/shifts/open', cashierToken, {
        method: 'POST',
        body: JSON.stringify({ branchId, openingCash: 1000 }),
      });
      assert.strictEqual(openRes.status, 201);
      createdShiftId = openRes.body.current.id;
      assert.strictEqual(openRes.body.current.expectedCash, undefined, 'CASHIER must NOT see expectedCash');

      const closeRes = await request(`/shifts/${createdShiftId}/close`, cashierToken, {
        method: 'POST',
        body: JSON.stringify({ actualCash: 1000 }),
      });
      assert.strictEqual(closeRes.status, 200);
      assert.strictEqual(closeRes.body.expectedCash, undefined, 'CASHIER must NOT see expectedCash on close');
      assert.strictEqual(closeRes.body.cashVariance, undefined, 'CASHIER must NOT see cashVariance on close');

      const ownerHistory = await request(`/shifts/current?branchId=${branchId}`, ownerToken);
      assert.strictEqual(ownerHistory.status, 200);
      const closedMatch = ownerHistory.body.history.find((h: any) => h.id === createdShiftId);
      assert(closedMatch && closedMatch.expectedCash !== undefined && closedMatch.cashVariance !== undefined, 'OWNER must see expectedCash and cashVariance');
      console.log('PASS: Blind Cash Shift hides expectedCash/cashVariance from CASHIER and exposes to OWNER');
    } else {
      assert.strictEqual(curBefore.body.current.expectedCash, undefined, 'CASHIER must NOT see expectedCash');
      console.log('PASS: Blind Cash Shift hides expectedCash from CASHIER');
    }
  } finally {
    await pool.query('UPDATE branches SET manager_pin = ? WHERE id = ?', [origPin ?? null, branchId]);
    if (createdShiftId) {
      await pool.query('DELETE FROM cash_shifts WHERE id = ?', [createdShiftId]);
    }
    for (const oid of createdOrderIds) {
      await pool.query('DELETE FROM order_payments WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM kot_items WHERE kot_id IN (SELECT id FROM kots WHERE order_id = ?)', [oid]);
      await pool.query('DELETE FROM kots WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM order_item_customizations WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)', [oid]);
      await pool.query('DELETE FROM order_items WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM order_taxes WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM order_discounts WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM orders WHERE id = ?', [oid]);
    }
    await pool.query("UPDATE restaurant_tables SET status = 'available' WHERE id IN (?, ?)", [table1Id, table2Id]);
    if (tempTableIds.length > 0) {
      await pool.query('DELETE FROM restaurant_tables WHERE id IN (?, ?)', tempTableIds);
    }
    if (tempAreaId) {
      await pool.query('DELETE FROM dining_areas WHERE id = ?', [tempAreaId]);
    }
    await pool.query('DELETE FROM branch_users WHERE user_id = ?', [cashierId]);
    await pool.query('DELETE FROM users WHERE id = ?', [cashierId]);
    await pool.end();
  }
}

main().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});

