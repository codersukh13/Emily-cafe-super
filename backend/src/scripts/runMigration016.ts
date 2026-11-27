import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';

async function run() {
  console.log('Starting Migration 016 (Shifts, Loyalty, Coupons, UPI VPA, Tokens)...');
  const conn = await pool.getConnection();

  try {
    const [dbRows] = await conn.query<RowDataPacket[]>('SELECT DATABASE() AS dbName');
    const dbName = dbRows[0]?.dbName || 'emily_cafe_db';

    const [colMeta] = await conn.query<RowDataPacket[]>(
      'SELECT COLLATION_NAME AS collationName FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [dbName, 'branches', 'id'],
    );
    const collation = colMeta[0]?.collationName || 'utf8mb4_0900_ai_ci';

    console.log('Creating cash_shifts...');
    await conn.query(`
      CREATE TABLE IF NOT EXISTS cash_shifts (
        id VARCHAR(36) PRIMARY KEY,
        branch_id VARCHAR(36) NOT NULL,
        opened_by_id VARCHAR(36) NOT NULL,
        closed_by_id VARCHAR(36) NULL,
        opening_cash DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
        expected_cash DECIMAL(12, 2) NULL,
        actual_cash DECIMAL(12, 2) NULL,
        cash_variance DECIMAL(12, 2) NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
        notes TEXT NULL,
        opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        closed_at TIMESTAMP NULL,
        INDEX idx_cash_shifts_branch_status (branch_id, status),
        CONSTRAINT fk_shift_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
        CONSTRAINT fk_shift_opener FOREIGN KEY (opened_by_id) REFERENCES users(id),
        CONSTRAINT fk_shift_closer FOREIGN KEY (closed_by_id) REFERENCES users(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=${collation}
    `);

    console.log('Creating coupons...');
    await conn.query(`
      CREATE TABLE IF NOT EXISTS coupons (
        id VARCHAR(36) PRIMARY KEY,
        restaurant_id VARCHAR(36) NOT NULL,
        code VARCHAR(40) NOT NULL,
        discount_type VARCHAR(20) NOT NULL,
        value DECIMAL(12, 2) NOT NULL,
        min_order_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
        max_discount DECIMAL(12, 2) NULL,
        valid_from DATETIME NULL,
        valid_until DATETIME NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_restaurant_coupon_code (restaurant_id, code),
        CONSTRAINT fk_coupon_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=${collation}
    `);

    console.log('Creating loyalty_wallets & loyalty_transactions...');
    await conn.query(`
      CREATE TABLE IF NOT EXISTS loyalty_wallets (
        customer_id VARCHAR(36) PRIMARY KEY,
        restaurant_id VARCHAR(36) NOT NULL,
        points_balance INT NOT NULL DEFAULT 0,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_loyalty_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
        CONSTRAINT fk_loyalty_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=${collation}
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS loyalty_transactions (
        id VARCHAR(36) PRIMARY KEY,
        customer_id VARCHAR(36) NOT NULL,
        order_id VARCHAR(36) NULL,
        type VARCHAR(20) NOT NULL,
        points INT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_loyalty_tx_customer (customer_id, created_at),
        CONSTRAINT fk_loyalty_tx_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
        CONSTRAINT fk_loyalty_tx_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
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

    await addCol('branches', 'upi_vpa', 'VARCHAR(120) NULL');
    await addCol('orders', 'token_number', 'INT NULL');

    console.log('Migration 016 completed successfully!');
  } finally {
    conn.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Migration 016 failed:', err);
  process.exit(1);
});

