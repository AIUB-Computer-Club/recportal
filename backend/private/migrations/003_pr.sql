-- PR workspace: PR role, shortlist, viva slots, call log, and removal tracking.

ALTER TABLE users MODIFY role ENUM('super_admin', 'board', 'pr') NOT NULL DEFAULT 'board';
-- PR accounts may only press "Send" on emails when a super admin allows it.
ALTER TABLE users ADD COLUMN can_send_email TINYINT(1) NOT NULL DEFAULT 0 AFTER role;

-- Viva slots: a group of applicants at a time and place (slot = information, never a restriction).
CREATE TABLE slots (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  season_id INT UNSIGNED NOT NULL,
  label VARCHAR(100) NOT NULL,
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  venue VARCHAR(150) NOT NULL DEFAULT '',
  capacity INT UNSIGNED NULL,
  position INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_slots_season (season_id, position),
  CONSTRAINT fk_slots_season FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Kept by uploads: only data/raw are refreshed from a CSV.
ALTER TABLE applicants ADD COLUMN shortlisted TINYINT(1) NOT NULL DEFAULT 0 AFTER is_removed;
ALTER TABLE applicants ADD COLUMN slot_id INT UNSIGNED NULL AFTER shortlisted;
ALTER TABLE applicants ADD COLUMN removed_at DATETIME NULL AFTER added_at;
ALTER TABLE applicants ADD CONSTRAINT fk_applicants_slot FOREIGN KEY (slot_id) REFERENCES slots(id) ON DELETE SET NULL;

-- One row per phone call made by PR.
CREATE TABLE call_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  season_id INT UNSIGNED NOT NULL,
  student_id VARCHAR(32) NOT NULL,
  user_id INT UNSIGNED NULL,
  outcome ENUM('confirmed', 'no_answer', 'call_back', 'switched_off', 'wrong_number', 'declined', 'other') NOT NULL,
  note VARCHAR(1000) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_calls_applicant (season_id, student_id, id),
  CONSTRAINT fk_calls_season FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE,
  CONSTRAINT fk_calls_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
