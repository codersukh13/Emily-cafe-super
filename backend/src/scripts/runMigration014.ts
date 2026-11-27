import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';

async function run() {
  console.log('Starting Migration 014 (POS Short Codes)...');
  const conn = await pool.getConnection();

  try {
    const [dbRows] = await conn.query<RowDataPacket[]>('SELECT DATABASE() AS dbName');
    const dbName = dbRows[0]?.dbName || 'emily_cafe_db';

    const [col] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [dbName, 'menu_items', 'short_code'],
    );
    if (!col[0]?.count) {
      console.log('Adding short_code column to menu_items...');
      await conn.query('ALTER TABLE menu_items ADD COLUMN short_code VARCHAR(20) NULL AFTER sku');
    } else {
      console.log('Column short_code already exists.');
    }

    const [idx] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?',
      [dbName, 'menu_items', 'idx_menu_items_short_code'],
    );
    if (!idx[0]?.count) {
      console.log('Creating idx_menu_items_short_code index...');
      await conn.query('CREATE INDEX idx_menu_items_short_code ON menu_items (restaurant_id, short_code)');
    } else {
      console.log('Index idx_menu_items_short_code already exists.');
    }

    console.log('Migration 014 completed successfully!');
  } finally {
    conn.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Migration 014 failed:', err);
  process.exit(1);
});

