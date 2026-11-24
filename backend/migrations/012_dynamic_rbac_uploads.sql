-- Migration 012: Dynamic RBAC Custom Roles, System Permissions, and Secure Uploads

-- 1. Create roles table
CREATE TABLE IF NOT EXISTS roles (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  name VARCHAR(80) NOT NULL,
  code VARCHAR(50) NOT NULL,
  description TEXT NULL,
  is_system BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_roles_restaurant_code (restaurant_id, code),
  INDEX idx_roles_restaurant (restaurant_id),
  CONSTRAINT fk_roles_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
);

-- 2. Create permissions table
CREATE TABLE IF NOT EXISTS permissions (
  id VARCHAR(36) PRIMARY KEY,
  code VARCHAR(60) NOT NULL UNIQUE,
  module VARCHAR(40) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Create role_permissions table
CREATE TABLE IF NOT EXISTS role_permissions (
  role_id VARCHAR(36) NOT NULL,
  permission_id VARCHAR(36) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (role_id, permission_id),
  INDEX idx_rp_role (role_id),
  INDEX idx_rp_perm (permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);

-- 4. Safely add custom_role_id to branch_users
SET @add_custom_role = (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'branch_users' AND COLUMN_NAME = 'custom_role_id'
    ),
    'ALTER TABLE branch_users ADD COLUMN custom_role_id VARCHAR(36) NULL, ADD CONSTRAINT fk_bu_custom_role FOREIGN KEY (custom_role_id) REFERENCES roles(id) ON DELETE SET NULL',
    'SELECT 1'
  )
);
PREPARE stmt_custom_role FROM @add_custom_role;
EXECUTE stmt_custom_role;
DEALLOCATE PREPARE stmt_custom_role;

