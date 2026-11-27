import { pool } from '../config/db';
import { signAccessToken } from '../utils/tokens';
import { createPosOrder, updateOrderStatus } from '../modules/orders/orders.service';

async function main() {
  const [rows]: any = await pool.query(
    `SELECT r.id AS restaurantId, r.owner_user_id AS ownerId, u.email, u.role, b.id AS branchId
       FROM restaurants r
       JOIN users u ON u.id = r.owner_user_id
       JOIN branches b ON b.restaurant_id = r.id
      WHERE r.status = 'active' AND b.status = 'active'
        AND EXISTS (SELECT 1 FROM menu_items mi WHERE mi.restaurant_id = r.id AND mi.status = 'active')
        AND EXISTS (SELECT 1 FROM restaurant_tables t JOIN dining_areas da ON da.id = t.dining_area_id WHERE da.branch_id = b.id AND t.status = 'available')
      LIMIT 1`,
  );
  if (!rows.length) {
    console.log('No active branch with menu + available table');
    await pool.end();
    return;
  }

  const { restaurantId, ownerId, email, role, branchId } = rows[0];
  const token = signAccessToken({ sub: ownerId, email, role });

  const controller = new AbortController();
  const res = await fetch(`http://localhost:4000/api/kots/stream?branchId=${branchId}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: controller.signal,
  });
  console.log('SSE HTTP status:', res.status, res.headers.get('content-type'));

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  const received: string[] = [];

  (async () => {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        for (const m of chunk.matchAll(/event:\s*(\S+)/g)) received.push(m[1]);
      }
    } catch {}
  })();

  await new Promise((r) => setTimeout(r, 300));

  const [items]: any = await pool.query(
    "SELECT id FROM menu_items WHERE restaurant_id = ? AND status = 'active' LIMIT 1",
    [restaurantId],
  );
  const [tables]: any = await pool.query(
    "SELECT t.id FROM restaurant_tables t JOIN dining_areas da ON da.id = t.dining_area_id WHERE da.branch_id = ? AND t.status = 'available' LIMIT 1",
    [branchId],
  );

  // 1. Toggle 86 / Out of Stock
  await fetch(`http://localhost:4000/api/menu/${restaurantId}/branches/${branchId}/items/${items[0].id}/availability`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ isAvailable: false }),
  });
  await fetch(`http://localhost:4000/api/menu/${restaurantId}/branches/${branchId}/items/${items[0].id}/availability`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ isAvailable: true }),
  });

  // 2. Create order + Fire KOT + Accept KOT
  const ord = await createPosOrder(ownerId, {
    branchId,
    orderType: 'DINE_IN',
    tableId: tables[0].id,
    items: [{ menuItemId: items[0].id, quantity: 1, addonIds: [] }],
  });
  const kotRes = await fetch(`http://localhost:4000/api/kots/orders/${ord.id}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  });
  const kotData: any = await kotRes.json();
  if (kotData.kots?.[0]?.id) {
    await fetch(`http://localhost:4000/api/kots/${kotData.kots[0].id}/accept`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
    });
  }
  await updateOrderStatus(ownerId, ord.id, 'CANCELLED');

  await new Promise((r) => setTimeout(r, 400));
  await reader.cancel().catch(() => {});
  controller.abort();

  console.log('SSE Events Received in real-time:', received);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

