-- Migration 017: Cashier Billing, Discount Cap, Short Codes & Blind Cash Shifts

-- 1. Safely add upi_vpa, max_cashier_discount_pct, manager_pin to branches
SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'branches' AND COLUMN_NAME = 'upi_vpa');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE branches ADD COLUMN upi_vpa VARCHAR(120) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'branches' AND COLUMN_NAME = 'max_cashier_discount_pct');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE branches ADD COLUMN max_cashier_discount_pct DECIMAL(5,2) NOT NULL DEFAULT 10.00', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'branches' AND COLUMN_NAME = 'manager_pin');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE branches ADD COLUMN manager_pin VARCHAR(120) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Safely add short_code to menu_items with index (restaurant_id, short_code)
SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'menu_items' AND COLUMN_NAME = 'short_code');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE menu_items ADD COLUMN short_code VARCHAR(20) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @idx_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'menu_items' AND INDEX_NAME = 'idx_menu_items_restaurant_shortcode');
SET @sql = IF(@idx_exists = 0, 'CREATE INDEX idx_menu_items_restaurant_shortcode ON menu_items (restaurant_id, short_code)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Safely add token_number and bill_printed_at to orders
SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'token_number');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE orders ADD COLUMN token_number INT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'bill_printed_at');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE orders ADD COLUMN bill_printed_at TIMESTAMP NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. Ensure cash_shifts table exists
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
  CONSTRAINT fk_cash_shifts_branch FOREIGN KEY (branch_id) REFERENCES branches(id),
  CONSTRAINT fk_cash_shifts_opened_by FOREIGN KEY (opened_by_id) REFERENCES users(id),
  CONSTRAINT fk_cash_shifts_closed_by FOREIGN KEY (closed_by_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

