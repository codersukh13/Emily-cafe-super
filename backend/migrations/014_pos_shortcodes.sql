-- Migration 014: POS Short Codes on Menu Items
-- Safely adds short_code VARCHAR(20) NULL to menu_items with index (restaurant_id, short_code).

SET @db_name = DATABASE();

SET @col_exists = (
  SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
   WHERE TABLE_SCHEMA = @db_name
     AND TABLE_NAME = 'menu_items'
     AND COLUMN_NAME = 'short_code'
);

SET @sql_add_col = IF(
  @col_exists = 0,
  'ALTER TABLE menu_items ADD COLUMN short_code VARCHAR(20) NULL AFTER sku',
  'SELECT 1'
);
PREPARE stmt1 FROM @sql_add_col;
EXECUTE stmt1;
DEALLOCATE PREPARE stmt1;

SET @idx_exists = (
  SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.STATISTICS
   WHERE TABLE_SCHEMA = @db_name
     AND TABLE_NAME = 'menu_items'
     AND INDEX_NAME = 'idx_menu_items_short_code'
);

SET @sql_add_idx = IF(
  @idx_exists = 0,
  'CREATE INDEX idx_menu_items_short_code ON menu_items (restaurant_id, short_code)',
  'SELECT 1'
);
PREPARE stmt2 FROM @sql_add_idx;
EXECUTE stmt2;
DEALLOCATE PREPARE stmt2;

