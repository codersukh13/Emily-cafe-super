-- Migration 020: Per-Platform Menu Pricing & Availability Overrides (Zomato / Swiggy)

CREATE TABLE IF NOT EXISTS platform_menu_overrides (
  id VARCHAR(36) PRIMARY KEY,
  branch_id VARCHAR(36) NOT NULL,
  menu_item_id VARCHAR(36) NOT NULL,
  platform VARCHAR(24) NOT NULL,
  price_override DECIMAL(12, 2) NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  last_synced_at TIMESTAMP NULL,
  UNIQUE KEY uq_platform_menu_override (branch_id, menu_item_id, platform),
  INDEX idx_pmo_branch_platform (branch_id, platform),
  CONSTRAINT fk_pmo_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  CONSTRAINT fk_pmo_menu_item FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
