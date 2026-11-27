import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { createPosOrder, transferOrderTable, mergeOrders, splitOrder, updateOrderStatus } from '../modules/orders/orders.service';
import { createKot, voidKotItem, listVoidLogs } from '../modules/kitchen/kot.service';

async function main() {
  console.log('=== E2E VERIFICATION: TRANSFER, MERGE, SPLIT & VOID KOT ===');

  const [ctxRows] = await pool.query<RowDataPacket[]>(
    `SELECT r.id AS restaurantId, r.owner_user_id AS ownerId, b.id AS branchId
       FROM restaurants r
       JOIN branches b ON b.restaurant_id = r.id
      WHERE r.status = 'active' AND b.status = 'active'
        AND EXISTS (SELECT 1 FROM menu_items mi WHERE mi.restaurant_id = r.id AND mi.status = 'active')
      LIMIT 1`,
  );
  if (!ctxRows.length) throw new Error('No active restaurant/branch with menu items found');
  const { restaurantId, ownerId, branchId } = ctxRows[0];

  let [tableRows] = await pool.query<RowDataPacket[]>(
    `SELECT t.id, t.table_number AS tableNumber
       FROM restaurant_tables t
       JOIN dining_areas da ON da.id = t.dining_area_id
      WHERE da.branch_id = ? AND t.status = 'available'
      LIMIT 3`,
    [branchId],
  );
  const createdTempTables: string[] = [];
  if (tableRows.length < 3) {
    let [areas] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM dining_areas WHERE branch_id = ? AND status = 'active' LIMIT 1",
      [branchId],
    );
    let areaId = areas[0]?.id;
    if (!areaId) {
      areaId = crypto.randomUUID();
      await pool.query('INSERT INTO dining_areas (id, branch_id, name) VALUES (?, ?, ?)', [areaId, branchId, 'Test Area']);
    }
    while (tableRows.length < 3) {
      const tid = crypto.randomUUID();
      const num = `VT${Date.now().toString().slice(-4)}${tableRows.length}`;
      await pool.query(
        'INSERT INTO restaurant_tables (id, dining_area_id, table_number, capacity, status) VALUES (?, ?, ?, 4, ?)',
        [tid, areaId, num, 'available'],
      );
      createdTempTables.push(tid);
      tableRows.push({ id: tid, tableNumber: num } as RowDataPacket);
    }
  }
  const [t1, t2, t3] = tableRows;

  const [menuRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, name FROM menu_items WHERE restaurant_id = ? AND status = 'active' LIMIT 2`,
    [restaurantId],
  );
  if (menuRows.length < 2) throw new Error('Need at least 2 active menu items');
  const [m1, m2] = menuRows;

  // 1. Create Order A on Table 1 & Fire KOT
  const orderA = await createPosOrder(ownerId, {
    branchId,
    orderType: 'DINE_IN',
    tableId: t1.id,
    items: [
      { menuItemId: m1.id, quantity: 1, addonIds: [] },
      { menuItemId: m2.id, quantity: 1, addonIds: [] },
    ],
  });
  const kotA = await createKot(ownerId, orderA.id);
  console.log('1. Created Order A:', orderA.orderNumber, 'KOT:', kotA.kotNumber, 'Total:', orderA.grandTotal);

  // 2. Transfer Table: T1 -> T2
  const transferRes = await transferOrderTable(ownerId, orderA.id, t2.id);
  console.log('2. Transferred Table:', transferRes.transferNote);

  // 3. Void 1 KOT item with reason
  const [kotItemRows] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM kot_items WHERE kot_id = ? LIMIT 1',
    [kotA.kots[0].id],
  );
  const voidRes = await voidKotItem(ownerId, kotItemRows[0].id, 'Guest changed mind');
  console.log('3. Voided KOT Item -> new Grand Total:', voidRes.grandTotal, '| Status:', voidRes.status);

  const voidLogs = await listVoidLogs(ownerId, branchId);
  console.log('   Void Logs count:', voidLogs.length, '| Latest reason:', (voidLogs[0] as any)?.reason);

  // 4. Create Order B on Table 3 & Merge A into B
  const orderB = await createPosOrder(ownerId, {
    branchId,
    orderType: 'DINE_IN',
    tableId: t3.id,
    items: [{ menuItemId: m1.id, quantity: 2, addonIds: [] }],
  });
  const mergeRes = await mergeOrders(ownerId, orderA.id, orderB.id);
  console.log('4. Merged Order A into B -> Combined Grand Total:', mergeRes.grandTotal);

  // 5. Split Order B equally into 2 bills
  const splitRes = await splitOrder(ownerId, orderB.id, { mode: 'EQUAL', equalParts: 2 });
  console.log('5. Split Order B -> Child bills:', splitRes.childOrders.map((c) => `${c.orderNumber} (₹${c.grandTotal})`));

  // Cleanup: cancel test orders so tables return to available
  for (const child of splitRes.childOrders) {
    await updateOrderStatus(ownerId, child.id, 'CANCELLED');
  }
  await updateOrderStatus(ownerId, orderB.id, 'CANCELLED');
  for (const tid of createdTempTables) {
    await pool.query('DELETE FROM restaurant_tables WHERE id = ?', [tid]);
  }
  console.log('=== ALL 4 FLOWS VERIFIED & CLEANED UP ===');
  await pool.end();
}

main().catch(async (err) => {
  console.error('Verification failed:', err);
  await pool.end();
  process.exit(1);
});
