-- One current call status + comment per applicant (PR panel). Additive only: nothing is deleted.
-- call_logs stays as the history of status changes.

ALTER TABLE applicants ADD COLUMN call_status ENUM('confirmed', 'no_answer', 'call_back', 'switched_off', 'wrong_number', 'declined', 'other') NULL AFTER slot_id;
ALTER TABLE applicants ADD COLUMN call_note VARCHAR(1000) NOT NULL DEFAULT '' AFTER call_status;
ALTER TABLE applicants ADD COLUMN call_updated_by INT UNSIGNED NULL AFTER call_note;
ALTER TABLE applicants ADD COLUMN call_updated_at DATETIME NULL AFTER call_updated_by;
ALTER TABLE applicants ADD CONSTRAINT fk_applicants_call_user FOREIGN KEY (call_updated_by) REFERENCES users(id) ON DELETE SET NULL;

-- Start from each applicant's latest logged call.
UPDATE applicants a
  JOIN (SELECT season_id, student_id, MAX(id) AS last_id FROM call_logs GROUP BY season_id, student_id) x
    ON x.season_id = a.season_id AND x.student_id = a.student_id
  JOIN call_logs c ON c.id = x.last_id
SET a.call_status = c.outcome, a.call_note = c.note, a.call_updated_by = c.user_id, a.call_updated_at = c.created_at;
