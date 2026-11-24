-- Migration 010: Scoped Settings, In-App Notifications, Immutable Audit Logs & Online Delivery Integrations (Zomato/Swiggy)

CREATE TABLE IF NOT EXISTS settings (
  id VARCHAR(36) PRIMARY KEY,
  scope_type VARCHAR(20) NOT NULL DEFAULT 'BRANCH', -- 'SYSTEM', 'RESTAURANT', 'BRANCH'
  scope_id VARCHAR(36) NOT NULL DEFAULT 'SYSTEM',   -- 'SYSTEM', restaurant_id, or branch_id
  restaurant_id VARCHAR(36) NULL,
  branch_id VARCHAR(36) NULL,
  setting_key VARCHAR(100) NOT NULL,
  setting_value JSON NOT NULL,
  updated_by_id VARCHAR(36) NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_scoped_setting (scope_type, scope_id, setting_key),
  INDEX idx_settings_restaurant (restaurant_id),
  INDEX idx_settings_branch (branch_id),
  CONSTRAINT fk_settings_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
  CONSTRAINT fk_settings_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  branch_id VARCHAR(36) NULL,
  user_id VARCHAR(36) NULL,
  type VARCHAR(40) NOT NULL, -- 'LOW_STOCK', 'NEW_ORDER', 'KOT_READY', 'NEW_RESERVATION', 'SUBSCRIPTION_EXPIRY', 'INTEGRATION_ERROR'
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  payload_json JSON NULL,
  read_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notifications_lookup (restaurant_id, branch_id, user_id, read_at),
  CONSTRAINT fk_notifications_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(36) PRIMARY KEY,
  actor_user_id VARCHAR(36) NULL,
  restaurant_id VARCHAR(36) NULL,
  branch_id VARCHAR(36) NULL,
  action VARCHAR(80) NOT NULL,
  module VARCHAR(60) NOT NULL,
  record_id VARCHAR(36) NULL,
  old_value_json JSON NULL,
  new_value_json JSON NULL,
  ip_address VARCHAR(64) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_logs_lookup (restaurant_id, branch_id, created_at),
  INDEX idx_audit_logs_module (module, action)
);

CREATE TABLE IF NOT EXISTS platform_integrations (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  branch_id VARCHAR(36) NOT NULL,
  platform VARCHAR(24) NOT NULL, -- 'ZOMATO', 'SWIGGY'
  outlet_id VARCHAR(120) NOT NULL,
  encrypted_credentials TEXT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'DISCONNECTED', -- 'CONNECTED', 'DISCONNECTED', 'ERROR'
  sync_settings_json JSON NULL,
  last_synced_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_branch_platform (branch_id, platform),
  INDEX idx_integrations_restaurant (restaurant_id),
  CONSTRAINT fk_integrations_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
  CONSTRAINT fk_integrations_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS external_orders (
  id VARCHAR(36) PRIMARY KEY,
  platform VARCHAR(24) NOT NULL, -- 'ZOMATO', 'SWIGGY'
  external_order_id VARCHAR(120) NOT NULL,
  internal_order_id VARCHAR(36) NOT NULL,
  branch_id VARCHAR(36) NOT NULL,
  sync_status VARCHAR(24) NOT NULL DEFAULT 'SYNCED',
  packaging_charge DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  delivery_charge DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  platform_commission DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  raw_payload_json JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_platform_external_order (platform, external_order_id),
  INDEX idx_external_orders_internal (internal_order_id),
  INDEX idx_external_orders_branch (branch_id),
  CONSTRAINT fk_external_orders_internal FOREIGN KEY (internal_order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_external_orders_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS integration_logs (
  id VARCHAR(36) PRIMARY KEY,
  integration_id VARCHAR(36) NOT NULL,
  event_type VARCHAR(60) NOT NULL,
  status VARCHAR(24) NOT NULL, -- 'SUCCESS', 'FAILED', 'RETRYING'
  error_code VARCHAR(60) NULL,
  error_message TEXT NULL,
  retry_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_integration_logs_int (integration_id, created_at),
  CONSTRAINT fk_integration_logs_int FOREIGN KEY (integration_id) REFERENCES platform_integrations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settlements (
  id VARCHAR(36) PRIMARY KEY,
  integration_id VARCHAR(36) NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  gross_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  discounts DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  platform_fees DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  other_charges DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  net_settlement DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'SETTLED', 'DISPUTED'
  settled_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_settlements_integration (integration_id, period_start, period_end),
  CONSTRAINT fk_settlements_int FOREIGN KEY (integration_id) REFERENCES platform_integrations(id) ON DELETE CASCADE
);
