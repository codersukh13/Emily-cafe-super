import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';

async function run() {
  console.log('Starting Migration 013 (Automation, Backups, 2FA)...');
  const conn = await pool.getConnection();

  try {
    const [dbRows] = await conn.query<RowDataPacket[]>('SELECT DATABASE() AS dbName');
    const dbName = dbRows[0]?.dbName || 'emily_cafe_db';

    // 1. Check & add totp_secret_encrypted
    const [col1] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [dbName, 'users', 'totp_secret_encrypted']
    );
    if (!col1[0]?.count) {
      console.log('Adding column totp_secret_encrypted to users...');
      await conn.query('ALTER TABLE users ADD COLUMN totp_secret_encrypted TEXT NULL');
    } else {
      console.log('Column totp_secret_encrypted already exists.');
    }

    // 2. Check & add totp_enabled
    const [col2] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [dbName, 'users', 'totp_enabled']
    );
    if (!col2[0]?.count) {
      console.log('Adding column totp_enabled to users...');
      await conn.query('ALTER TABLE users ADD COLUMN totp_enabled BOOLEAN NOT NULL DEFAULT FALSE');
    } else {
      console.log('Column totp_enabled already exists.');
    }

    // 3. Create backup_logs table
    console.log('Creating backup_logs table if not exists...');
    await conn.query(`
      CREATE TABLE IF NOT EXISTS backup_logs (
        id VARCHAR(36) PRIMARY KEY,
        filename VARCHAR(255) NOT NULL,
        file_size_bytes BIGINT NOT NULL DEFAULT 0,
        status VARCHAR(30) NOT NULL DEFAULT 'COMPLETED',
        error_message TEXT NULL,
        triggered_by_id VARCHAR(36) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_backup_logs_created (created_at),
        INDEX idx_backup_logs_status (status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Check subscriptions.id definition
    const [subCol] = await conn.query<RowDataPacket[]>(
      'SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, CHARACTER_SET_NAME, COLLATION_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [dbName, 'subscriptions', 'id']
    );
    console.log('subscriptions.id column details:', subCol[0]);

    const charSet = subCol[0]?.CHARACTER_SET_NAME || 'utf8mb4';
    const collation = subCol[0]?.COLLATION_NAME || 'utf8mb4_0900_ai_ci';

    // 4. Create subscription_reminder_logs table
    console.log('Creating subscription_reminder_logs table if not exists...');
    await conn.query(`
      CREATE TABLE IF NOT EXISTS subscription_reminder_logs (
        id VARCHAR(36) PRIMARY KEY,
        subscription_id VARCHAR(36) CHARACTER SET ${charSet} COLLATE ${collation} NOT NULL,
        reminder_type VARCHAR(40) NOT NULL,
        sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_sub_reminder (subscription_id, reminder_type),
        INDEX idx_sub_reminder_sent (sent_at),
        FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    console.log('Migration 013 applied successfully!');
  } finally {
    conn.release();
    await pool.end();
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Migration 013 failed:', err);
    process.exit(1);
  });
