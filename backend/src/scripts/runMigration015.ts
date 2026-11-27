import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';

async function run() {
  console.log('Starting Migration 015 (Table Ops & Void KOT Logs)...');
  const conn = await pool.getConnection();

  try {
    const [dbRows] = await conn.query<RowDataPacket[]>('SELECT DATABASE() AS dbName');
    const dbName = dbRows[0]?.dbName || 'emily_cafe_db';

    const [colMeta] = await conn.query<RowDataPacket[]>(
      'SELECT COLLATION_NAME AS collationName FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [dbName, 'kot_items', 'id'],
    );
    const collation = colMeta[0]?.collationName || 'utf8mb4_0900_ai_ci';

    console.log('Creating kot_void_logs table if not exists...');
    await conn.query(`
      CREATE TABLE IF NOT EXISTS kot_void_logs (
        id VARCHAR(36) PRIMARY KEY,
        branch_id VARCHAR(36) NOT NULL,
        order_id VARCHAR(36) NOT NULL,
        kot_item_id VARCHAR(36) NOT NULL,
        item_name VARCHAR(180) NOT NULL,
        voided_qty DECIMAL(12, 3) NOT NULL,
        reason VARCHAR(255) NOT NULL,
        voided_by_id VARCHAR(36) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_kot_void_logs_branch_created (branch_id, created_at),
        INDEX idx_kot_void_logs_order (order_id),
        CONSTRAINT fk_void_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
        CONSTRAINT fk_void_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        CONSTRAINT fk_void_kot_item FOREIGN KEY (kot_item_id) REFERENCES kot_items(id) ON DELETE CASCADE,
        CONSTRAINT fk_void_user FOREIGN KEY (voided_by_id) REFERENCES users(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=${collation}
    `);

    const addCol = async (table: string, col: string, defSql: string) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
        [dbName, table, col],
      );
      if (!rows[0]?.count) {
        console.log(`Adding ${col} to ${table}...`);
        await conn.query(`ALTER TABLE ${table} ADD COLUMN ${col} ${defSql}`);
      } else {
        console.log(`Column ${table}.${col} already exists.`);
      }
    };

    await addCol('kot_items', 'void_reason', 'VARCHAR(255) NULL');
    await addCol('order_items', 'is_voided', 'BOOLEAN NOT NULL DEFAULT FALSE');
    await addCol('kots', 'transfer_note', 'VARCHAR(120) NULL');

    console.log('Migration 015 completed successfully!');
  } finally {
    conn.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Migration 015 failed:', err);
  process.exit(1);
});

