-- Migration 018: Manager PIN (Argon2) & Anti-Theft KOT Void Logs

-- 1. Safely add manager_pin_hash to branch_users and users
SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'branch_users' AND COLUMN_NAME = 'manager_pin_hash');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE branch_users ADD COLUMN manager_pin_hash VARCHAR(255) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'manager_pin_hash');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE users ADD COLUMN manager_pin_hash VARCHAR(255) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Safely add void_reason to kot_items and is_voided to order_items
SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kot_items' AND COLUMN_NAME = 'void_reason');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE kot_items ADD COLUMN void_reason VARCHAR(255) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'order_items' AND COLUMN_NAME = 'is_voided');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE order_items ADD COLUMN is_voided BOOLEAN NOT NULL DEFAULT FALSE', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Create append-only kot_void_logs & safely add approved_by_id
CREATE TABLE IF NOT EXISTS kot_void_logs (
  id VARCHAR(36) PRIMARY KEY,
  branch_id VARCHAR(36) NOT NULL,
  order_id VARCHAR(36) NOT NULL,
  kot_item_id VARCHAR(36) NOT NULL,
  item_name VARCHAR(180) NOT NULL,
  voided_qty DECIMAL(12, 3) NOT NULL,
  reason VARCHAR(255) NOT NULL,
  voided_by_id VARCHAR(36) NOT NULL,
  approved_by_id VARCHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_kot_void_logs_branch_created (branch_id, created_at),
  CONSTRAINT fk_kot_void_logs_branch FOREIGN KEY (branch_id) REFERENCES branches(id),
  CONSTRAINT fk_kot_void_logs_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_kot_void_logs_kot_item FOREIGN KEY (kot_item_id) REFERENCES kot_items(id),
  CONSTRAINT fk_kot_void_logs_voided_by FOREIGN KEY (voided_by_id) REFERENCES users(id),
  CONSTRAINT fk_kot_void_logs_approved_by FOREIGN KEY (approved_by_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kot_void_logs' AND COLUMN_NAME = 'approved_by_id');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE kot_void_logs ADD COLUMN approved_by_id VARCHAR(36) NULL, ADD CONSTRAINT fk_kot_void_logs_approved_by FOREIGN KEY (approved_by_id) REFERENCES users(id)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

