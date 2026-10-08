-- Email to applicants + "new in latest upload" tracking.

-- When each applicant first appeared in the season (kept when they are re-uploaded or restored).
ALTER TABLE applicants ADD COLUMN added_at DATETIME NULL AFTER is_removed;
UPDATE applicants SET added_at = updated_at WHERE added_at IS NULL;

-- Reusable text with {{placeholders}} taken from the CSV columns.
CREATE TABLE email_templates (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_templates_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One campaign per purpose per season (e.g. "Viva slot"); stays open for late additions.
CREATE TABLE email_campaigns (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  season_id INT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  template_id INT UNSIGNED NULL,
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  status_filter VARCHAR(255) NOT NULL DEFAULT '[]',
  status ENUM('draft', 'sending', 'paused', 'idle') NOT NULL DEFAULT 'draft',
  pause_reason VARCHAR(255) NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_campaign_name (season_id, name),
  CONSTRAINT fk_campaigns_season FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE,
  CONSTRAINT fk_campaigns_template FOREIGN KEY (template_id) REFERENCES email_templates(id) ON DELETE SET NULL,
  CONSTRAINT fk_campaigns_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every email ever prepared or sent. Test emails have campaign_id NULL.
CREATE TABLE email_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  campaign_id INT UNSIGNED NULL,
  season_id INT UNSIGNED NOT NULL,
  student_id VARCHAR(32) NOT NULL,
  to_email VARCHAR(255) NOT NULL,
  to_name VARCHAR(255) NOT NULL DEFAULT '',
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  status ENUM('draft', 'queued', 'sending', 'sent', 'failed', 'bounced', 'cancelled') NOT NULL DEFAULT 'draft',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at DATETIME NULL,
  last_error VARCHAR(500) NULL,
  message_id VARCHAR(255) NULL,
  is_test TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  queued_at DATETIME NULL,
  sent_at DATETIME NULL,
  bounced_at DATETIME NULL,
  bounce_reason VARCHAR(500) NULL,
  UNIQUE KEY uniq_campaign_student (campaign_id, student_id),
  KEY idx_messages_queue (status, next_attempt_at),
  KEY idx_messages_applicant (season_id, student_id),
  CONSTRAINT fk_messages_campaign FOREIGN KEY (campaign_id) REFERENCES email_campaigns(id) ON DELETE CASCADE,
  CONSTRAINT fk_messages_season FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
