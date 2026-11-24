-- Migration 006: SaaS Subscriptions, Plans, and Payment Records

CREATE TABLE IF NOT EXISTS subscription_plans (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  price DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  billing_cycle VARCHAR(20) NOT NULL DEFAULT 'MONTHLY',
  branch_limit INT NOT NULL DEFAULT 1,
  user_limit INT NOT NULL DEFAULT 5,
  features_json JSON NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  plan_id VARCHAR(36) NOT NULL,
  starts_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  grace_days INT NOT NULL DEFAULT 3,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  payment_status VARCHAR(24) NOT NULL DEFAULT 'PAID',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
  FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  INDEX idx_sub_restaurant (restaurant_id, status),
  INDEX idx_sub_expires (expires_at)
);

CREATE TABLE IF NOT EXISTS subscription_payments (
  id VARCHAR(36) PRIMARY KEY,
  subscription_id VARCHAR(36) NOT NULL,
  amount DECIMAL(12, 2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  provider_ref VARCHAR(120) NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'COMPLETED',
  paid_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE,
  INDEX idx_sub_pay_sub (subscription_id)
);

-- Seed default plans idempotently
INSERT INTO subscription_plans (id, name, price, billing_cycle, branch_limit, user_limit, features_json, is_active)
VALUES
  ('plan-basic-default', 'Basic', 999.00, 'MONTHLY', 1, 5, '["pos", "kot", "billing", "tables"]', TRUE),
  ('plan-pro-default', 'Professional', 2999.00, 'MONTHLY', 5, 25, '["pos", "kot", "billing", "tables", "crm", "reservations", "analytics"]', TRUE),
  ('plan-ent-default', 'Enterprise', 9999.00, 'MONTHLY', -1, -1, '["all"]', TRUE)
ON DUPLICATE KEY UPDATE
  price = VALUES(price),
  billing_cycle = VALUES(billing_cycle),
  branch_limit = VALUES(branch_limit),
  user_limit = VALUES(user_limit),
  features_json = VALUES(features_json),
  is_active = VALUES(is_active);

-- Ensure all existing restaurants have an active subscription (seed with Professional plan for 1 year)
INSERT INTO subscriptions (id, restaurant_id, plan_id, starts_at, expires_at, grace_days, status, payment_status)
SELECT
  UUID(),
  r.id,
  'plan-pro-default',
  NOW(),
  DATE_ADD(NOW(), INTERVAL 1 YEAR),
  3,
  'ACTIVE',
  'PAID'
FROM restaurants r
WHERE NOT EXISTS (
  SELECT 1 FROM subscriptions s WHERE s.restaurant_id = r.id AND s.status IN ('ACTIVE', 'EXPIRING')
);

