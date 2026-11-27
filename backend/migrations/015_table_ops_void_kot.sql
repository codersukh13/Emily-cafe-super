-- Migration 015: Table Operations (Transfer/Merge/Split) & Anti-Theft Void KOT Logs

CREATE TABLE IF NOT EXISTS kot_void_logs (
  id VARCHAR(36) PRIMARY KEY,
  branch_id VARCHAR(36) NOT NULL,
  order_id VARCHAR(36) NOT NULL,
  kot_item_id VARCHAR(36) NOT NULL,
  item_name VARCHAR(180) NOT NULL,
  voided_qty DECIMAL(12, 3) NOT NULL,
  reason VARCHAR(255) NOT NULL,
  voided_by_id VARCHAR(36) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_kot_void_logs_branch_created (branch_id, created_at),
  INDEX idx_kot_void_logs_order (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

