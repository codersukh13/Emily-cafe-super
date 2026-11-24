-- Migration 007: Inventory Ledger, Suppliers, Purchases, and Inter-Branch Stock Transfers

CREATE TABLE IF NOT EXISTS inventory_items (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  name VARCHAR(140) NOT NULL,
  sku VARCHAR(60) NULL,
  unit VARCHAR(24) NOT NULL,
  reorder_level DECIMAL(12, 3) NOT NULL DEFAULT 0.000,
  allow_negative_stock BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
  INDEX idx_inv_rest_status (restaurant_id, status),
  INDEX idx_inv_sku (restaurant_id, sku)
);

CREATE TABLE IF NOT EXISTS branch_inventory (
  branch_id VARCHAR(36) NOT NULL,
  inventory_item_id VARCHAR(36) NOT NULL,
  on_hand_qty DECIMAL(12, 3) NOT NULL DEFAULT 0.000,
  avg_unit_cost DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (branch_id, inventory_item_id),
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  branch_id VARCHAR(36) NOT NULL,
  inventory_item_id VARCHAR(36) NOT NULL,
  movement_type VARCHAR(30) NOT NULL,
  qty_delta DECIMAL(12, 3) NOT NULL,
  unit_cost DECIMAL(12, 2) NULL,
  reference_type VARCHAR(40) NULL,
  reference_id VARCHAR(36) NULL,
  notes TEXT NULL,
  created_by_id VARCHAR(36) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_inv_tx_branch_item (branch_id, inventory_item_id, created_at),
  INDEX idx_inv_tx_ref (reference_type, reference_id)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  name VARCHAR(120) NOT NULL,
  company_name VARCHAR(160) NULL,
  mobile VARCHAR(20) NULL,
  email VARCHAR(191) NULL,
  address TEXT NULL,
  gst_number VARCHAR(30) NULL,
  payment_terms VARCHAR(100) NULL,
  opening_balance DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
  INDEX idx_supp_rest (restaurant_id, status)
);

CREATE TABLE IF NOT EXISTS purchases (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  branch_id VARCHAR(36) NOT NULL,
  supplier_id VARCHAR(36) NOT NULL,
  po_number VARCHAR(60) NOT NULL,
  order_date DATE NOT NULL,
  expected_delivery_date DATE NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
  payment_status VARCHAR(24) NOT NULL DEFAULT 'UNPAID',
  subtotal DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  tax_total DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  grand_total DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  paid_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  notes TEXT NULL,
  created_by_id VARCHAR(36) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_branch_po (branch_id, po_number),
  INDEX idx_purchases_branch_status (branch_id, status),
  INDEX idx_purchases_supplier (supplier_id)
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id VARCHAR(36) PRIMARY KEY,
  purchase_id VARCHAR(36) NOT NULL,
  inventory_item_id VARCHAR(36) NOT NULL,
  ordered_qty DECIMAL(12, 3) NOT NULL,
  received_qty DECIMAL(12, 3) NOT NULL DEFAULT 0.000,
  unit_cost DECIMAL(12, 2) NOT NULL,
  tax_rate DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  line_total DECIMAL(12, 2) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE,
  FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id) ON DELETE RESTRICT,
  INDEX idx_pi_purchase (purchase_id)
);

CREATE TABLE IF NOT EXISTS stock_transfers (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  transfer_number VARCHAR(60) NOT NULL,
  source_branch_id VARCHAR(36) NOT NULL,
  destination_branch_id VARCHAR(36) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'REQUESTED',
  requested_by_id VARCHAR(36) NULL,
  approved_by_id VARCHAR(36) NULL,
  dispatched_by_id VARCHAR(36) NULL,
  received_by_id VARCHAR(36) NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
  FOREIGN KEY (source_branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  FOREIGN KEY (destination_branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  FOREIGN KEY (requested_by_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (approved_by_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (dispatched_by_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (received_by_id) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_rest_transfer_num (restaurant_id, transfer_number),
  INDEX idx_transfers_src (source_branch_id, status),
  INDEX idx_transfers_dest (destination_branch_id, status)
);

CREATE TABLE IF NOT EXISTS stock_transfer_items (
  id VARCHAR(36) PRIMARY KEY,
  transfer_id VARCHAR(36) NOT NULL,
  inventory_item_id VARCHAR(36) NOT NULL,
  requested_qty DECIMAL(12, 3) NOT NULL,
  dispatched_qty DECIMAL(12, 3) NOT NULL DEFAULT 0.000,
  received_qty DECIMAL(12, 3) NOT NULL DEFAULT 0.000,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (transfer_id) REFERENCES stock_transfers(id) ON DELETE CASCADE,
  FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id) ON DELETE RESTRICT,
  INDEX idx_sti_transfer (transfer_id)
);

