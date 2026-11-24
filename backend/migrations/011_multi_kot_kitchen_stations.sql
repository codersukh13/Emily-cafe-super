-- Migration 011: Multi-KOT per Order, Kitchen Station Routing & Running Table Orders

-- 1. Kitchen Stations table per branch
CREATE TABLE IF NOT EXISTS kitchen_stations (
  id VARCHAR(36) PRIMARY KEY,
  branch_id VARCHAR(36) NOT NULL,
  name VARCHAR(80) NOT NULL,
  code VARCHAR(30) NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_station_branch_code (branch_id, code),
  INDEX idx_kitchen_stations_branch (branch_id),
  CONSTRAINT fk_stations_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
);

-- 2. Safely drop single-KOT restriction uq_kots_order on kots
SET @drop_uq_kots_order = (
  SELECT IF(
    EXISTS(
      SELECT 1 FROM information_schema.STATISTICS 
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kots' AND INDEX_NAME = 'uq_kots_order'
    ),
    'ALTER TABLE kots DROP INDEX uq_kots_order',
    'SELECT 1'
  )
);
PREPARE stmt_drop_uq FROM @drop_uq_kots_order;
EXECUTE stmt_drop_uq;
DEALLOCATE PREPARE stmt_drop_uq;

-- 3. Safely add station_id to kots
SET @add_kots_station_id = (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kots' AND COLUMN_NAME = 'station_id'
    ),
    'ALTER TABLE kots ADD COLUMN station_id VARCHAR(36) NULL, ADD CONSTRAINT fk_kots_station FOREIGN KEY (station_id) REFERENCES kitchen_stations(id) ON DELETE SET NULL',
    'SELECT 1'
  )
);
PREPARE stmt_station FROM @add_kots_station_id;
EXECUTE stmt_station;
DEALLOCATE PREPARE stmt_station;

-- 4. Safely add kot_sequence to kots
SET @add_kots_seq = (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kots' AND COLUMN_NAME = 'kot_sequence'
    ),
    'ALTER TABLE kots ADD COLUMN kot_sequence INT NOT NULL DEFAULT 1',
    'SELECT 1'
  )
);
PREPARE stmt_seq FROM @add_kots_seq;
EXECUTE stmt_seq;
DEALLOCATE PREPARE stmt_seq;

-- 5. Safely add kot_sent to order_items
SET @add_order_items_kot_sent = (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'order_items' AND COLUMN_NAME = 'kot_sent'
    ),
    'ALTER TABLE order_items ADD COLUMN kot_sent BOOLEAN NOT NULL DEFAULT FALSE',
    'SELECT 1'
  )
);
PREPARE stmt_kot_sent FROM @add_order_items_kot_sent;
EXECUTE stmt_kot_sent;
DEALLOCATE PREPARE stmt_kot_sent;

-- Mark existing items with KOTs as kot_sent = TRUE
UPDATE order_items oi
JOIN kot_items ki ON ki.order_item_id = oi.id
SET oi.kot_sent = TRUE;

-- 6. Safely add kitchen_station_id to categories
SET @add_cat_station = (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND COLUMN_NAME = 'kitchen_station_id'
    ),
    'ALTER TABLE categories ADD COLUMN kitchen_station_id VARCHAR(36) NULL, ADD CONSTRAINT fk_categories_station FOREIGN KEY (kitchen_station_id) REFERENCES kitchen_stations(id) ON DELETE SET NULL',
    'SELECT 1'
  )
);
PREPARE stmt_cat_station FROM @add_cat_station;
EXECUTE stmt_cat_station;
DEALLOCATE PREPARE stmt_cat_station;

-- 7. Safely add kitchen_station_id to menu_items
SET @add_item_station = (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'menu_items' AND COLUMN_NAME = 'kitchen_station_id'
    ),
    'ALTER TABLE menu_items ADD COLUMN kitchen_station_id VARCHAR(36) NULL, ADD CONSTRAINT fk_menu_items_station FOREIGN KEY (kitchen_station_id) REFERENCES kitchen_stations(id) ON DELETE SET NULL',
    'SELECT 1'
  )
);
PREPARE stmt_item_station FROM @add_item_station;
EXECUTE stmt_item_station;
DEALLOCATE PREPARE stmt_item_station;

