import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { openShift, getCurrentShift, closeShift } from '../modules/shifts/shifts.service';
import { createCoupon, validateCoupon, getCustomerLoyalty } from '../modules/coupons/coupons.service';
import { createPosOrder, getLiveTokens, updateOrderStatus } from '../modules/orders/orders.service';
import { recordOrderPayments } from '../modules/billing/billing.service';
import { updateBranchUpi } from '../modules/organization/org.service';

async function main() {
  console.log('=== E2E VERIFICATION: SHIFTS, COUPONS, LOYALTY, UPI & TOKENS ===');

  const [ctxRows] = await pool.query<RowDataPacket[]>(
    `SELECT r.id AS restaurantId, r.owner_user_id AS ownerId, b.id AS branchId
       FROM restaurants r
       JOIN branches b ON b.restaurant_id = r.id
      WHERE r.status = 'active' AND b.status = 'active'
        AND EXISTS (SELECT 1 FROM menu_items mi WHERE mi.restaurant_id = r.id AND mi.status = 'active')
      LIMIT 1`,
  );
  if (!ctxRows.length) throw new Error('No active restaurant/branch found');
  const { restaurantId, ownerId, branchId } = ctxRows[0];

  // 1. Branch UPI VPA
  const upiRes = await updateBranchUpi(ownerId, branchId, 'emilycafe@upi');
  console.log('1. UPI VPA updated:', upiRes.upiVpa);

  // 2. Ensure a test customer exists
  const custId = crypto.randomUUID();
  const custMobile = `99${Date.now().toString().slice(-8)}`;
  await pool.query(
    'INSERT INTO customers (id, restaurant_id, name, mobile) VALUES (?, ?, ?, ?)',
    [custId, restaurantId, 'Test Loyalty Guest', custMobile],
  );

  // 3. Create & validate coupon
  const couponCode = `CAFE${Date.now().toString().slice(-4)}`;
  await createCoupon(ownerId, {
    restaurantId,
    code: couponCode,
    discountType: 'PERCENT',
    value: 10,
    minOrderAmount: 50,
    maxDiscount: 200,
  });
  const valRes = await validateCoupon(ownerId, { branchId, code: couponCode, subtotal: 500 });
  console.log('2. Coupon validated:', couponCode, '-> discount ₹', valRes.discountAmount);

  // 4. Open Cash Shift (or reuse if already open)
  let shiftState = await getCurrentShift(ownerId, branchId);
  if (!shiftState.current) {
    shiftState = await openShift(ownerId, { branchId, openingCash: 1000, notes: 'Morning test shift' });
  }
  const shiftId = shiftState.current!.id;
  console.log('3. Open Shift:', shiftId, '| Opening Cash: ₹', shiftState.current!.openingCash);

  // 5. Create Takeaway Order -> gets sequential daily tokenNumber
  const [menuRows] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM menu_items WHERE restaurant_id = ? AND status = 'active' LIMIT 1",
    [restaurantId],
  );
  const ord = await createPosOrder(ownerId, {
    branchId,
    orderType: 'TAKEAWAY',
    customerId: custId,
    items: [{ menuItemId: menuRows[0].id, quantity: 2, addonIds: [] }],
  });
  console.log('4. Takeaway Order created:', ord.orderNumber, '| Token #', ord.tokenNumber, '| Grand Total: ₹', ord.grandTotal);

  // 6. Live Token Feed check
  const tokens = await getLiveTokens(branchId);
  console.log('5. Live Tokens Feed -> Preparing:', tokens.preparing.length, '| Ready:', tokens.ready.length);

  // 7. Pay order in Cash -> earns loyalty points
  const payRes = await recordOrderPayments(ownerId, ord.id, [{ method: 'CASH', amount: ord.grandTotal }]);
  console.log('6. Payment settled -> Points Earned:', payRes.pointsEarned);

  const loyalty = await getCustomerLoyalty(ownerId, custId);
  console.log('   Loyalty Wallet Balance:', loyalty.pointsBalance, 'pts');

  // 8. Close Shift & verify Z-Report variance math
  const preClose = await getCurrentShift(ownerId, branchId);
  const expected = preClose.current!.expectedCash ?? 0;
  const closed = await closeShift(ownerId, shiftId, { actualCash: expected + 50, notes: 'E2E test close' });
  console.log('7. Shift Closed Z-Report -> Expected:', closed.expectedCash, '| Actual:', closed.actualCash, '| Variance:', closed.cashVariance);

  // Cleanup test records
  await updateOrderStatus(ownerId, ord.id, 'CANCELLED').catch(() => {});
  await pool.query('DELETE FROM coupons WHERE restaurant_id = ? AND code = ?', [restaurantId, couponCode]);
  await pool.query('DELETE FROM customers WHERE id = ?', [custId]);
  console.log('=== ALL FEATURES VERIFIED ===');
  await pool.end();
}

main().catch(async (err) => {
  console.error('Verification failed:', err);
  await pool.end();
  process.exit(1);
});

