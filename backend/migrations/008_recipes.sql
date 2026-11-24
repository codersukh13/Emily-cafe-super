-- Migration 008: Menu Item Recipes, Wastage %, and Automatic Stock Deduction

CREATE TABLE IF NOT EXISTS recipes (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  menu_item_id VARCHAR(36) NOT NULL,
  variant_id VARCHAR(36) NULL,
  version INT NOT NULL DEFAULT 1,
  wastage_percent DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
  FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
  FOREIGN KEY (variant_id) REFERENCES menu_item_variants(id) ON DELETE CASCADE,
  INDEX idx_recipe_rest_item (restaurant_id, menu_item_id),
  INDEX idx_recipe_variant (variant_id),
  INDEX idx_recipe_status (status)
);

CREATE TABLE IF NOT EXISTS recipe_items (
  id VARCHAR(36) PRIMARY KEY,
  recipe_id VARCHAR(36) NOT NULL,
  inventory_item_id VARCHAR(36) NOT NULL,
  quantity DECIMAL(12, 3) NOT NULL,
  unit VARCHAR(24) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE,
  FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id) ON DELETE CASCADE,
  INDEX idx_recipe_items_recipe (recipe_id),
  INDEX idx_recipe_items_inventory (inventory_item_id)
);

-- Idempotent index for sale deduction tracking on inventory_transactions
SET @dbname = DATABASE();
SET @tablename = 'inventory_transactions';
SET @indexname = 'uq_inv_tx_order_deduction';
SET @preparedStatement = (SELECT IF(
  (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = @dbname
      AND TABLE_NAME = @tablename
      AND INDEX_NAME = @indexname
  ) > 0,
  'SELECT 1',
  'ALTER TABLE inventory_transactions ADD UNIQUE KEY uq_inv_tx_order_deduction (reference_type, reference_id, inventory_item_id, movement_type)'
));
PREPARE alterIfNotExists FROM @preparedStatement;
EXECUTE alterIfNotExists;
DEALLOCATE PREPARE alterIfNotExists;

