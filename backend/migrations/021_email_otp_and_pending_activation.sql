-- 021_email_otp_and_pending_activation.sql
-- Mandatory Email OTP verification + Restaurant Pending Super Admin Activation

CREATE TABLE IF NOT EXISTS email_otps (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  email VARCHAR(191) NOT NULL,
  purpose VARCHAR(24) NOT NULL,
  otp_hash VARCHAR(64) NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_email_otps_user_purpose_created (user_id, purpose, created_at),
  CONSTRAINT fk_email_otps_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Ensure restaurants.status safely accommodates 'pending_approval', 'active', 'inactive', 'suspended'
ALTER TABLE restaurants
  MODIFY COLUMN status VARCHAR(32) NOT NULL DEFAULT 'active';
