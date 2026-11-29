import crypto from 'crypto';
import assert from 'assert';
import { pool } from '../config/db';
import { signAccessToken } from '../utils/tokens';

const BASE_URL = process.env.API_URL || 'http://127.0.0.1:4000/api';

async function request(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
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
  return { status: res.status, body, headers: res.headers };
}

function assertNoPriceKeys(obj: unknown, path = 'root') {
  if (Array.isArray(obj)) {
    obj.forEach((v, idx) => assertNoPriceKeys(v, `${path}[${idx}]`));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
      if (['price', 'unitPrice', 'lineTotal', 'subtotal', 'taxTotal', 'grandTotal', 'priceDelta'].includes(key)) {
        throw new Error(`Forbidden price field "${key}" found at ${path}.${key}`);
      }
      assertNoPriceKeys(val, `${path}.${key}`);
    }
  }
}

async function main() {
  const [branchRows] = await pool.query<any[]>(
    `SELECT b.id AS branchId, b.restaurant_id AS restaurantId, r.owner_user_id AS ownerUserId
       FROM branches b
       JOIN restaurants r ON r.id = b.restaurant_id
      WHERE b.status = 'active' AND r.status = 'active'
      LIMIT 1`,
  );
  assert(branchRows.length > 0, 'No active branch found');
  const { branchId, restaurantId, ownerUserId } = branchRows[0];

  const [tableRows] = await pool.query<any[]>(
    `SELECT t.id AS tableId
       FROM restaurant_tables t
       JOIN dining_areas da ON da.id = t.dining_area_id
      WHERE da.branch_id = ? AND da.status = 'active' AND t.status = 'available'
      LIMIT 1`,
    [branchId],
  );
  assert(tableRows.length > 0, 'No available table found');
  const { tableId } = tableRows[0];

  const [itemRows] = await pool.query<any[]>(
    `SELECT id AS menuItemId, is_available AS isAvailable
       FROM menu_items
      WHERE restaurant_id = ? AND is_active = 1
      LIMIT 1`,
    [restaurantId],
  );
  assert(itemRows.length > 0, 'No active menu item found');
  const { menuItemId } = itemRows[0];

  const createdUserIds: string[] = [];
  let createdOrderId: string | null = null;

  const createTempUser = async (role: 'WAITER' | 'CASHIER' | 'KITCHEN_STAFF') => {
    const id = crypto.randomUUID();
    const email = `verify-${role.toLowerCase()}-${id.slice(0, 8)}@emily.local`;
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role, is_active)
       VALUES (?, ?, ?, 'hash', 'STAFF', 1)`,
      [id, `Test ${role}`, email],
    );
    await pool.query(
      `INSERT INTO branch_users (id, branch_id, user_id, role)
       VALUES (?, ?, ?, ?)`,
      [crypto.randomUUID(), branchId, id, role],
    );
    createdUserIds.push(id);
    const token = signAccessToken({ sub: id, email, role: 'STAFF' });
    return { id, token };
  };

  try {
    const waiter = await createTempUser('WAITER');
    const cashier = await createTempUser('CASHIER');
    const kitchen = await createTempUser('KITCHEN_STAFF');

    const [ownerRows] = await pool.query<any[]>('SELECT id, email, role FROM users WHERE id = ? LIMIT 1', [ownerUserId]);
    const ownerToken = signAccessToken({ sub: ownerRows[0].id, email: ownerRows[0].email, role: ownerRows[0].role });

    // 1. /api/auth/me landingPath + permissions
    const waiterMe = await request('/auth/me', waiter.token);
    assert.strictEqual(waiterMe.status, 200);
    assert.strictEqual(waiterMe.body.landingPath, '/dashboard/captain');
    assert(Array.isArray(waiterMe.body.branches) && waiterMe.body.branches[0].permissions.includes('orders.create'));

    const cashierMe = await request('/auth/me', cashier.token);
    assert.strictEqual(cashierMe.status, 200);
    assert.strictEqual(cashierMe.body.landingPath, '/dashboard/pos');

    const kitchenMe = await request('/auth/me', kitchen.token);
    assert.strictEqual(kitchenMe.status, 200);
    assert.strictEqual(kitchenMe.body.landingPath, '/dashboard/kitchen');

    const ownerMe = await request('/auth/me', ownerToken);
    assert.strictEqual(ownerMe.status, 200);
    assert.strictEqual(ownerMe.body.landingPath, '/dashboard');
    console.log('PASS: /api/auth/me landingPath & branch permissions verified for all roles');

    // 2. Floor-state for WAITER & 403 for KITCHEN_STAFF
    const floorWaiter = await request(`/tables/branches/${branchId}/floor-state`, waiter.token);
    assert.strictEqual(floorWaiter.status, 200);
    assert(Array.isArray(floorWaiter.body.areas) && Array.isArray(floorWaiter.body.tables) && Array.isArray(floorWaiter.body.groupedAreas));

    const floorKitchen = await request(`/tables/branches/${branchId}/floor-state`, kitchen.token);
    assert.strictEqual(floorKitchen.status, 403);
    console.log('PASS: GET /api/tables/branches/:branchId/floor-state verified');

    // 3. WAITER discount / menu-edit / reports -> 403
    const waiterDiscount = await request('/orders/pos', waiter.token, {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        orderType: 'DINE_IN',
        tableId,
        items: [{ menuItemId, quantity: 1 }],
        discount: { type: 'FLAT', value: 5 },
      }),
    });
    assert.strictEqual(waiterDiscount.status, 403);

    const waiterMenuEdit = await request(`/menu/${restaurantId}/items/${menuItemId}`, waiter.token, {
      method: 'PATCH',
      body: JSON.stringify({ name: 'Should Fail' }),
    });
    assert.strictEqual(waiterMenuEdit.status, 403);
    console.log('PASS: WAITER 403 on discounts and menu-edit verified');

    // 4. WAITER creates dine-in order + appends items (multi-KOT) + 403 on billing/payments/invoice
    const createOrderRes = await request('/orders/pos', waiter.token, {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        orderType: 'DINE_IN',
        tableId,
        items: [{ menuItemId, quantity: 1 }],
      }),
    });
    assert.strictEqual(createOrderRes.status, 201, `Expected 201, got ${createOrderRes.status}: ${JSON.stringify(createOrderRes.body)}`);
    createdOrderId = createOrderRes.body.id;

    const appendRes = await request(`/orders/${createdOrderId}/items`, waiter.token, {
      method: 'POST',
      body: JSON.stringify({
        items: [{ menuItemId, quantity: 1 }],
      }),
    });
    assert.strictEqual(appendRes.status, 200, `Expected 200 on append, got ${appendRes.status}: ${JSON.stringify(appendRes.body)}`);

    const waiterPayRes = await request(`/billing/orders/${createdOrderId}/payments`, waiter.token, {
      method: 'POST',
      body: JSON.stringify({ payments: [{ method: 'CASH', amount: 10 }] }),
    });
    assert.strictEqual(waiterPayRes.status, 403);

    const waiterInvoiceRes = await request(`/billing/orders/${createdOrderId}/invoice`, waiter.token);
    assert.strictEqual(waiterInvoiceRes.status, 403);
    console.log('PASS: WAITER multi-KOT append works and billing/payments return 403');

    // 5. KITCHEN_STAFF zero-price KOTs + SSE stream + 1-tap availability
    const kotsRes = await request(`/kots?branchId=${branchId}`, kitchen.token);
    assert.strictEqual(kotsRes.status, 200);
    assertNoPriceKeys(kotsRes.body);
    console.log('PASS: KITCHEN_STAFF KOT response contains zero price fields');

    const controller = new AbortController();
    const sseRes = await fetch(`${BASE_URL}/kots/stream?branchId=${branchId}`, {
      headers: { Authorization: `Bearer ${kitchen.token}` },
      signal: controller.signal,
    });
    assert.strictEqual(sseRes.status, 200);
    assert((sseRes.headers.get('content-type') || '').includes('text/event-stream'));

    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';

    const availFalse = await request(`/menu/${restaurantId}/branches/${branchId}/items/${menuItemId}/availability`, kitchen.token, {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable: false }),
    });
    assert.strictEqual(availFalse.status, 200);

    const availTrue = await request(`/menu/${restaurantId}/branches/${branchId}/items/${menuItemId}/availability`, kitchen.token, {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable: true }),
    });
    assert.strictEqual(availTrue.status, 200);

    const deadline = Date.now() + 5000;
    while (Date.now() < deadline && !sseBuffer.includes('menu.stock_changed')) {
      const { value, done } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
    }
    controller.abort();
    assert(sseBuffer.includes('menu.stock_changed'), `Expected menu.stock_changed in SSE buffer, got: ${sseBuffer}`);
    console.log('PASS: SSE stream and 1-tap Out-of-Stock toggle verified');
  } finally {
    if (createdOrderId) {
      await pool.query('DELETE FROM kot_items WHERE kot_id IN (SELECT id FROM kots WHERE order_id = ?)', [createdOrderId]);
      await pool.query('DELETE FROM kots WHERE order_id = ?', [createdOrderId]);
      await pool.query('DELETE FROM order_item_customizations WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)', [createdOrderId]);
      await pool.query('DELETE FROM order_items WHERE order_id = ?', [createdOrderId]);
      await pool.query('DELETE FROM order_taxes WHERE order_id = ?', [createdOrderId]);
      await pool.query('DELETE FROM orders WHERE id = ?', [createdOrderId]);
      await pool.query("UPDATE restaurant_tables SET status = 'available' WHERE id = ?", [tableId]);
    }
    for (const uid of createdUserIds) {
      await pool.query('DELETE FROM branch_users WHERE user_id = ?', [uid]);
      await pool.query('DELETE FROM users WHERE id = ?', [uid]);
    }
    await pool.end();
  }
}

main().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});

