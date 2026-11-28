-- Migration 005: Access control, board ownership, and search indexing

-- 1. Add evaluated_by and claimed_at to evaluations table
ALTER TABLE evaluations
  ADD COLUMN evaluated_by INT UNSIGNED NULL AFTER note,
  ADD COLUMN claimed_at DATETIME NULL AFTER evaluated_by;

ALTER TABLE evaluations
  ADD CONSTRAINT fk_evaluations_evaluator FOREIGN KEY (evaluated_by) REFERENCES users(id) ON DELETE SET NULL;

-- 2. Backfill existing evaluations so current updated_by becomes evaluated_by
UPDATE evaluations
  SET evaluated_by = updated_by,
      claimed_at = updated_at
  WHERE evaluated_by IS NULL AND updated_by IS NOT NULL;

-- 3. Add search performance indexes on applicants table
CREATE INDEX idx_applicants_shortlist_search ON applicants (season_id, is_removed, shortlisted, full_name(100));
CREATE INDEX idx_applicants_shortlist_id ON applicants (season_id, is_removed, shortlisted, student_id);
