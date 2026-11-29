import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { pool } from '../src/config/db';
import { signAccessToken } from '../src/utils/tokens';

function findPriceKeys(obj: unknown, trail = 'root'): string[] {
  const hits: string[] = [];
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => hits.push(...findPriceKeys(v, `${trail}[${i}]`)));
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (['price', 'unitPrice', 'lineTotal', 'subtotal', 'taxTotal', 'grandTotal', 'priceDelta'].includes(k)) {
        hits.push(`${trail}.${k}`);
      }
      hits.push(...findPriceKeys(v, `${trail}.${k}`));
    }
  }
  return hits;
}

describe('Role Isolation, Cross-Branch Isolation, Manager PIN & Blind Shifts', () => {
  let branchId = '';
  let otherBranchId = '';
  let restaurantId = '';
  let ownerUserId = '';
  let menuItemId = '';
  let origOwnerPinHash: string | null = null;

  let ownerToken = '';
  let waiterToken = '';
  let cashierToken = '';
  let kitchenToken = '';

  const createdUserIds: string[] = [];
  const createdOrderIds: string[] = [];
  let createdShiftId: string | null = null;
  let tempOtherAreaId: string | null = null;
  let createdOtherBranch = false;

  beforeAll(async () => {
    const sqlPath = path.resolve(__dirname, '../migrations/018_manager_pin_void_logs.sql');
    const raw = fs.readFileSync(sqlPath, 'utf8');
    const statements = raw
      .split(/\r?\n/)
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await pool.query(stmt);
    }

    const [branches] = await pool.query<any[]>(
      `SELECT b.id AS branchId, b.restaurant_id AS restaurantId, r.owner_user_id AS ownerUserId
         FROM branches b
         JOIN restaurants r ON r.id = b.restaurant_id
        WHERE b.status = 'active' AND r.status = 'active'
          AND EXISTS (SELECT 1 FROM menu_items mi WHERE mi.restaurant_id = r.id AND mi.status = 'active')
        LIMIT 2`,
    );
    expect(branches.length).toBeGreaterThan(0);
    branchId = branches[0].branchId;
    restaurantId = branches[0].restaurantId;
    ownerUserId = branches[0].ownerUserId;

    if (branches.length > 1) {
      otherBranchId = branches[1].branchId;
    } else {
      otherBranchId = crypto.randomUUID();
      createdOtherBranch = true;
      await pool.query(
        `INSERT INTO branches (id, restaurant_id, code, name, status) VALUES (?, ?, 'TEST2', 'Test Branch 2', 'active')`,
        [otherBranchId, restaurantId],
      );
      tempOtherAreaId = crypto.randomUUID();
      await pool.query(
        `INSERT INTO dining_areas (id, branch_id, name, sort_order, status) VALUES (?, ?, 'Temp Area', 1, 'active')`,
        [tempOtherAreaId, otherBranchId],
      );
    }

    const [items] = await pool.query<any[]>(
      `SELECT id FROM menu_items WHERE restaurant_id = ? AND status = 'active' LIMIT 1`,
      [restaurantId],
    );
    expect(items.length).toBeGreaterThan(0);
    menuItemId = items[0].id;

    const [owners] = await pool.query<any[]>(
      'SELECT id, email, role, manager_pin_hash AS pinHash FROM users WHERE id = ? LIMIT 1',
      [ownerUserId],
    );
    origOwnerPinHash = owners[0].pinHash ?? null;
    ownerToken = signAccessToken({ sub: owners[0].id, email: owners[0].email, role: owners[0].role });

    const makeRoleUser = async (role: 'WAITER' | 'CASHIER' | 'KITCHEN_STAFF') => {
      const uid = crypto.randomUUID();
      const email = `vitest-${role.toLowerCase()}-${uid.slice(0, 8)}@emily.local`;
      await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role, is_active) VALUES (?, ?, ?, 'hash', 'STAFF', 1)`,
        [uid, `Vitest ${role}`, email],
      );
      await pool.query(
        `INSERT INTO branch_users (id, branch_id, user_id, role, assigned_by_id) VALUES (?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), branchId, uid, role, ownerUserId],
      );
      createdUserIds.push(uid);
      return signAccessToken({ sub: uid, email, role: 'STAFF' });
    };

    waiterToken = await makeRoleUser('WAITER');
    cashierToken = await makeRoleUser('CASHIER');
    kitchenToken = await makeRoleUser('KITCHEN_STAFF');
  });

  afterAll(async () => {
    await pool.query('UPDATE users SET manager_pin_hash = ? WHERE id = ?', [origOwnerPinHash, ownerUserId]);
    if (createdShiftId) {
      await pool.query('DELETE FROM cash_shifts WHERE id = ?', [createdShiftId]);
    }
    for (const oid of createdOrderIds) {
      await pool.query('DELETE FROM kot_void_logs WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM order_payments WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM kot_items WHERE kot_id IN (SELECT id FROM kots WHERE order_id = ?)', [oid]);
      await pool.query('DELETE FROM kots WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM order_item_customizations WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)', [oid]);
      await pool.query('DELETE FROM order_items WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM order_taxes WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM order_discounts WHERE order_id = ?', [oid]);
      await pool.query('DELETE FROM orders WHERE id = ?', [oid]);
    }
    for (const uid of createdUserIds) {
      await pool.query('DELETE FROM branch_users WHERE user_id = ?', [uid]);
      await pool.query('DELETE FROM users WHERE id = ?', [uid]);
    }
    if (tempOtherAreaId) {
      await pool.query('DELETE FROM dining_areas WHERE id = ?', [tempOtherAreaId]);
    }
    if (createdOtherBranch) {
      await pool.query('DELETE FROM branches WHERE id = ?', [otherBranchId]);
    }
    await pool.end();
  });

  it('blocks WAITER from discounts, menu edits, void logs, and Z-Report', async () => {
    const discRes = await request(app)
      .post('/api/orders/pos')
      .set('Authorization', `Bearer ${waiterToken}`)
      .send({
        branchId,
        orderType: 'TAKEAWAY',
        items: [{ menuItemId, quantity: 1 }],
        discount: { type: 'FLAT', value: 5 },
      });
    expect(discRes.status).toBe(403);

    const menuRes = await request(app)
      .patch(`/api/menu/${restaurantId}/branches/${branchId}/items/${menuItemId}/availability`)
      .set('Authorization', `Bearer ${waiterToken}`)
      .send({ isAvailable: false });
    expect(menuRes.status).toBe(403);

    const voidLogRes = await request(app)
      .get(`/api/kots/void-logs?branchId=${branchId}`)
      .set('Authorization', `Bearer ${waiterToken}`);
    expect(voidLogRes.status).toBe(403);

    const zRes = await request(app)
      .get(`/api/shifts/z-report?branchId=${branchId}`)
      .set('Authorization', `Bearer ${waiterToken}`);
    expect(zRes.status).toBe(403);
  });

  it('isolates KITCHEN_STAFF from floor-state & prices', async () => {
    const floorRes = await request(app)
      .get(`/api/tables/branches/${branchId}/floor-state`)
      .set('Authorization', `Bearer ${kitchenToken}`);
    expect(floorRes.status).toBe(403);

    const kotRes = await request(app)
      .get(`/api/kots?branchId=${branchId}`)
      .set('Authorization', `Bearer ${kitchenToken}`);
    expect(kotRes.status).toBe(200);
    expect(findPriceKeys(kotRes.body)).toEqual([]);
  });

  it('enforces cross-branch isolation for CASHIER and WAITER', async () => {
    const res1 = await request(app)
      .get(`/api/tables/branches/${otherBranchId}/floor-state`)
      .set('Authorization', `Bearer ${waiterToken}`);
    expect([403, 404]).toContain(res1.status);

    const res2 = await request(app)
      .get(`/api/shifts/current?branchId=${otherBranchId}`)
      .set('Authorization', `Bearer ${cashierToken}`);
    expect([403, 404]).toContain(res2.status);
  });

  it('enforces Argon2 Manager PIN for above-cap discounts, KOT voids, and refunds', async () => {
    // Cashier cannot set Manager PIN
    const setPinCashier = await request(app)
      .put(`/api/org/branches/${branchId}/manager-pin`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ pin: '4321' });
    expect(setPinCashier.status).toBe(403);

    // Owner sets Manager PIN
    const setPinOwner = await request(app)
      .put(`/api/org/branches/${branchId}/manager-pin`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ pin: '4321' });
    expect(setPinOwner.status).toBe(200);

    // Above-cap discount (25% > 10%) blocked without PIN, allowed with PIN
    const noPinDisc = await request(app)
      .post('/api/orders/pos')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        branchId,
        orderType: 'TAKEAWAY',
        items: [{ menuItemId, quantity: 1 }],
        discount: { type: 'PERCENT', value: 25 },
      });
    expect(noPinDisc.status).toBe(403);

    const withPinDisc = await request(app)
      .post('/api/orders/pos')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        branchId,
        orderType: 'TAKEAWAY',
        items: [{ menuItemId, quantity: 2 }],
        discount: { type: 'PERCENT', value: 25 },
        managerPin: '4321',
      });
    expect(withPinDisc.status).toBe(201);
    const orderId = withPinDisc.body.id as string;
    createdOrderIds.push(orderId);

    // Send KOT then test Cashier void with/without Manager PIN
    const kotRes = await request(app)
      .post(`/api/kots/orders/${orderId}`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({});
    expect(kotRes.status).toBe(201);

    const [kotItems] = await pool.query<any[]>(
      `SELECT ki.id FROM kot_items ki JOIN kots k ON k.id = ki.kot_id WHERE k.order_id = ? LIMIT 1`,
      [orderId],
    );
    const kotItemId = kotItems[0].id as string;

    const voidNoPin = await request(app)
      .post(`/api/kots/items/${kotItemId}/void`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ reason: 'Customer changed mind' });
    expect(voidNoPin.status).toBe(403);

    // Create a second order to keep item non-voided for payment + refund test
    const payOrderRes = await request(app)
      .post('/api/orders/pos')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        branchId,
        orderType: 'TAKEAWAY',
        items: [{ menuItemId, quantity: 1 }],
      });
    expect(payOrderRes.status).toBe(201);
    const payOrderId = payOrderRes.body.id as string;
    createdOrderIds.push(payOrderId);

    const voidWithPin = await request(app)
      .post(`/api/kots/items/${kotItemId}/void`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ reason: 'Wrong entry', managerPin: '4321' });
    expect(voidWithPin.status).toBe(200);
    expect(voidWithPin.body.status).toBe('Cancelled');

    // Void logs accessible to OWNER, blocked for CASHIER
    const logsCashier = await request(app)
      .get(`/api/kots/void-logs?branchId=${branchId}`)
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(logsCashier.status).toBe(403);

    const logsOwner = await request(app)
      .get(`/api/kots/void-logs?branchId=${branchId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(logsOwner.status).toBe(200);
    expect(logsOwner.body.some((l: any) => l.kotItemId === kotItemId)).toBe(true);

    // Collect payment then test refund requires Manager PIN for Cashier
    const payTotal = Number(payOrderRes.body.grandTotal);
    const payRes = await request(app)
      .post(`/api/orders/${payOrderId}/payments`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ payments: [{ method: 'CASH', amount: payTotal }] });
    expect(payRes.status).toBe(201);

    const refundNoPin = await request(app)
      .post(`/api/orders/${payOrderId}/refund`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ amount: Math.min(10, payTotal), reason: 'Overcharged' });
    expect(refundNoPin.status).toBe(403);

    const refundWithPin = await request(app)
      .post(`/api/orders/${payOrderId}/refund`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ amount: Math.min(10, payTotal), reason: 'Overcharged', managerPin: '4321' });
    expect(refundWithPin.status).toBe(200);
  });

  it('hides expectedCash/cashVariance from CASHIER and exposes Z-Report to OWNER', async () => {
    const curRes = await request(app)
      .get(`/api/shifts/current?branchId=${branchId}`)
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(curRes.status).toBe(200);

    if (!curRes.body.current) {
      const openRes = await request(app)
        .post('/api/shifts/open')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ branchId, openingCash: 500 });
      expect(openRes.status).toBe(201);
      createdShiftId = openRes.body.current.id;
      expect(openRes.body.current.expectedCash).toBeUndefined();

      const closeRes = await request(app)
        .post(`/api/shifts/${createdShiftId}/close`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ actualCash: 450 });
      expect(closeRes.status).toBe(200);
      expect(closeRes.body.expectedCash).toBeUndefined();
      expect(closeRes.body.cashVariance).toBeUndefined();
    }

    const zCashier = await request(app)
      .get(`/api/shifts/z-report?branchId=${branchId}`)
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(zCashier.status).toBe(403);

    const zOwner = await request(app)
      .get(`/api/shifts/z-report?branchId=${branchId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(zOwner.status).toBe(200);
    expect(zOwner.body.payments).toBeDefined();
    expect(zOwner.body.voids).toBeDefined();
    if (createdShiftId) {
      const shiftEntry = zOwner.body.shifts.find((s: any) => s.id === createdShiftId);
      expect(shiftEntry).toBeDefined();
      expect(shiftEntry.cashVariance).toBe(shiftEntry.actualCash - shiftEntry.expectedCash);
    }
  });
});

