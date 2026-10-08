<?php
require __DIR__ . '/_init.php';

$pdo = db();
// Everyone signed in may read evaluations; only boards and super admins change them (PR is read-only).
$user = require_user($_SERVER['REQUEST_METHOD'] === 'GET' ? null : array('super_admin', 'board'));

function load_evaluation($seasonId, $studentId) {
    $stmt = db()->prepare(
        'SELECT e.student_id, e.status, e.note, e.updated_at, u.display_name
         FROM evaluations e LEFT JOIN users u ON u.id = e.updated_by
         WHERE e.season_id = ? AND e.student_id = ?'
    );
    $stmt->execute(array($seasonId, $studentId));
    return $stmt->fetch() ?: null;
}

function format_evaluation($row) {
    return array(
        'status' => $row['status'],
        'note' => $row['note'],
        'updatedBy' => $row['display_name'],
        'updatedAt' => $row['updated_at'],
    );
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $season = season_for_request($user);
    if (!$season) json_out(array('season' => null, 'evaluations' => new stdClass()));

    $stmt = $pdo->prepare(
        'SELECT e.student_id, e.status, e.note, e.updated_at, u.display_name
         FROM evaluations e LEFT JOIN users u ON u.id = e.updated_by
         WHERE e.season_id = ?'
    );
    $stmt->execute(array($season['id']));
    $evaluations = array();
    foreach ($stmt->fetchAll() as $row) {
        $evaluations[$row['student_id']] = format_evaluation($row);
    }
    json_out(array('season' => $season, 'evaluations' => (object) $evaluations));
}

// POST: change status and/or note of one applicant in the ACTIVE season.
require_method('POST');
$body = read_json();
$season = active_season();
if (!$season) fail(409, 'There is no active season.');

$studentId = trim(isset($body['studentId']) ? (string) $body['studentId'] : '');
$hasStatus = array_key_exists('status', $body);
$hasNote = array_key_exists('note', $body);
if ($studentId === '' || (!$hasStatus && !$hasNote)) fail(422, 'studentId and status or note are required.');

if ($hasStatus && !in_array($body['status'], STATUSES, true)) fail(422, 'Invalid status.');
if ($hasNote && (!is_string($body['note']) || mb_strlen($body['note']) > NOTE_MAX_LENGTH)) {
    fail(422, 'Note must be text up to ' . NOTE_MAX_LENGTH . ' characters.');
}

$exists = $pdo->prepare('SELECT COUNT(*) FROM applicants WHERE season_id = ? AND student_id = ? AND is_removed = 0');
$exists->execute(array($season['id'], $studentId));
if ((int) $exists->fetchColumn() === 0) fail(404, 'Applicant is not in the active season.');

$pdo->beginTransaction();
$current = load_evaluation($season['id'], $studentId);
$oldStatus = $current ? $current['status'] : 'unreviewed';
$oldNote = $current ? $current['note'] : '';
$newStatus = $hasStatus ? $body['status'] : $oldStatus;
$newNote = $hasNote ? $body['note'] : $oldNote;

$pdo->prepare(
    'INSERT INTO evaluations (season_id, student_id, status, note, updated_by) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE status = VALUES(status), note = VALUES(note), updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP'
)->execute(array($season['id'], $studentId, $newStatus, $newNote, $user['id']));

if ($newStatus !== $oldStatus) audit($user['id'], $season['id'], $studentId, 'status', $oldStatus, $newStatus);
if ($newNote !== $oldNote) audit($user['id'], $season['id'], $studentId, 'note', $oldNote, $newNote);
$pdo->commit();

json_out(array('success' => true, 'studentId' => $studentId, 'evaluation' => format_evaluation(load_evaluation($season['id'], $studentId))));
