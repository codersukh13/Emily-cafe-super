import { app } from './app';
import { env } from './config/env';
import { pool } from './config/db';
import { emitBranchEvent } from './utils/realtime';
import { initSubscriptionCron } from './jobs/subscriptionExpiryJob';
import { initBackupCron } from './jobs/backupJob';

app.listen(env.PORT, () => {
  console.log(`API running on http://localhost:${env.PORT}`);

  // Initialize automated background jobs
  initSubscriptionCron();
  initBackupCron();

  // Auto-release tables stuck in 'cleaning' after 2 minutes
  setInterval(async () => {
    try {
      const [rows] = await pool.query<Array<{ id: string; branchId: string } & import('mysql2/promise').RowDataPacket>>(
        `SELECT t.id, da.branch_id AS branchId
           FROM restaurant_tables t
           JOIN dining_areas da ON da.id = t.dining_area_id
          WHERE t.status = 'cleaning'
            AND t.updated_at <= DATE_SUB(NOW(), INTERVAL 2 MINUTE)`,
      );
      if (rows.length > 0) {
        const ids = rows.map((r) => r.id);
        await pool.query(
          `UPDATE restaurant_tables SET status = 'available' WHERE id IN (${ids.map(() => '?').join(',')}) AND status = 'cleaning'`,
          ids,
        );
        const branchIds = [...new Set(rows.map((r) => r.branchId))];
        for (const bid of branchIds) {
          emitBranchEvent(bid, 'order.updated', { reason: 'table_cleaning_auto_available' });
        }
      }
    } catch {
      // ignore transient DB polling errors
    }
  }, 30000);
});