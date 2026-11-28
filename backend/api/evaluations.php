<?php
require __DIR__ . '/_init.php';

$pdo = db();
// PR accounts are completely blocked from viewing or updating evaluations.
$user = require_user(array('super_admin', 'board'));

function load_evaluation($seasonId, $studentId) {
    $stmt = db()->prepare(
        'SELECT e.student_id, e.status, e.note, e.updated_at, e.evaluated_by, e.claimed_at,
                u.display_name AS updated_by_name, b.display_name AS evaluated_by_name
         FROM evaluations e
         LEFT JOIN users u ON u.id = e.updated_by
         LEFT JOIN users b ON b.id = e.evaluated_by
         WHERE e.season_id = ? AND e.student_id = ?'
    );
    $stmt->execute(array($seasonId, $studentId));
    return $stmt->fetch() ?: null;
}

function format_evaluation($row, $isSuperAdmin = false) {
    $data = array(
        'status' => $row['status'],
        'note' => $row['note'],
        'updatedBy' => $row['updated_by_name'] ?: $row['evaluated_by_name'],
        'updatedAt' => $row['updated_at'],
        'claimedAt' => $row['claimed_at'],
    );
    if ($isSuperAdmin) {
        $data['evaluatedById'] = $row['evaluated_by'] ? (int) $row['evaluated_by'] : null;
        $data['evaluatedByName'] = $row['evaluated_by_name'];
    }
    return $data;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    // Full evaluations list is super-admin only; enforce before season check.
    if ($user['role'] !== 'super_admin' && !isset($_GET['studentId']) && !isset($_GET['mine'])) {
        fail(403, 'Boards cannot list all evaluations. Use ?studentId= or ?mine=1.');
    }
    $season = season_for_request($user);
    if (!$season) json_out(array('season' => null, 'evaluations' => new stdClass()));

    // 1. Single applicant evaluation lookup (used by boards and admin)
    if (isset($_GET['studentId']) && $_GET['studentId'] !== '') {
        $studentId = trim((string) $_GET['studentId']);
        $row = load_evaluation($season['id'], $studentId);

        if (!$row) {
            json_out(array('evaluation' => null, 'locked' => false));
        }

        // If board account: check ownership
        if ($user['role'] === 'board') {
            $isOwner = $row['evaluated_by'] === null || (int) $row['evaluated_by'] === (int) $user['id'];
            if (!$isOwner) {
                // Strictly hide status, note, and which board evaluated
                json_out(array('evaluation' => null, 'locked' => true));
            }
            json_out(array('evaluation' => format_evaluation($row), 'locked' => false, 'isOwner' => true));
        }

        // Super admin sees all details
        json_out(array('evaluation' => format_evaluation($row, true), 'locked' => false, 'isOwner' => true));
    }

    // 2. "My evaluations" list (for board members)
    if (isset($_GET['mine']) && $user['role'] === 'board') {
        $stmt = $pdo->prepare(
            'SELECT e.student_id, e.status, e.note, e.updated_at, e.claimed_at, e.evaluated_by,
                    u.display_name AS updated_by_name, b.display_name AS evaluated_by_name,
                    a.data, s.id AS slot_id, s.label, s.starts_at, s.ends_at, s.venue, s.position AS slot_position,
                    a.call_status AS last_call
             FROM evaluations e
             LEFT JOIN applicants a ON a.season_id = e.season_id AND a.student_id = e.student_id
             LEFT JOIN slots s ON s.id = a.slot_id
             LEFT JOIN users u ON u.id = e.updated_by
             LEFT JOIN users b ON b.id = e.evaluated_by
             WHERE e.season_id = ? AND e.evaluated_by = ?
             ORDER BY e.claimed_at DESC, e.updated_at DESC'
        );
        $stmt->execute(array($season['id'], $user['id']));
        $evaluations = array();
        $applicants = array();
        foreach ($stmt->fetchAll() as $row) {
            $evaluations[$row['student_id']] = format_evaluation($row);
            if ($row['data']) {
                $app = json_decode($row['data'], true);
                unset($app['email'], $app['phone'], $app['contactNumber'], $app['emergencyContact']);
                $app['slot'] = $row['slot_id'] ? array(
                    'id' => (int) $row['slot_id'],
                    'label' => $row['label'],
                    'startsAt' => $row['starts_at'],
                    'endsAt' => $row['ends_at'],
                    'venue' => $row['venue'],
                    'position' => (int) $row['slot_position'],
                ) : null;
                $app['phoneConfirmed'] = $row['last_call'] === 'confirmed';
                $applicants[] = $app;
            }
        }
        json_out(array('season' => $season, 'evaluations' => (object) $evaluations, 'applicants' => $applicants));
    }

    // 3. Full evaluations list: SUPER ADMIN ONLY
    if ($user['role'] !== 'super_admin') {
        fail(403, 'Boards cannot list all evaluations. Use ?studentId= or ?mine=1.');
    }

    $stmt = $pdo->prepare(
        'SELECT e.student_id, e.status, e.note, e.updated_at, e.claimed_at, e.evaluated_by,
                u.display_name AS updated_by_name, b.display_name AS evaluated_by_name
         FROM evaluations e
         LEFT JOIN users u ON u.id = e.updated_by
         LEFT JOIN users b ON b.id = e.evaluated_by
         WHERE e.season_id = ?'
    );
    $stmt->execute(array($season['id']));
    $evaluations = array();
    foreach ($stmt->fetchAll() as $row) {
        $evaluations[$row['student_id']] = format_evaluation($row, true);
    }
    json_out(array('season' => $season, 'evaluations' => (object) $evaluations));
}

// POST actions
require_method('POST');
$body = read_json();
$season = active_season();
if (!$season) fail(409, 'There is no active season.');

$action = isset($body['action']) ? $body['action'] : '';
$studentId = trim(isset($body['studentId']) ? (string) $body['studentId'] : '');
if ($studentId === '') fail(422, 'studentId is required.');

// Admin action: Release board claim
if ($action === 'release') {
    if ($user['role'] !== 'super_admin') fail(403, 'Super admin only.');
    $pdo->prepare('UPDATE evaluations SET evaluated_by = NULL, claimed_at = NULL WHERE season_id = ? AND student_id = ?')
        ->execute(array($season['id'], $studentId));
    audit($user['id'], $season['id'], $studentId, 'evaluation_release', null, 'Claim released');
    json_out(array('success' => true, 'studentId' => $studentId));
}

// Admin action: Reassign evaluation to a different board
if ($action === 'reassign') {
    if ($user['role'] !== 'super_admin') fail(403, 'Super admin only.');
    $targetUserId = (int) (isset($body['targetUserId']) ? $body['targetUserId'] : 0);
    $target = db()->prepare('SELECT id, display_name FROM users WHERE id = ?');
    $target->execute(array($targetUserId));
    $targetUser = $target->fetch();
    if (!$targetUser) fail(404, 'Target user not found.');

    $now = date('Y-m-d H:i:s');
    $pdo->prepare('UPDATE evaluations SET evaluated_by = ?, claimed_at = ? WHERE season_id = ? AND student_id = ?')
        ->execute(array($targetUserId, $now, $season['id'], $studentId));
    audit($user['id'], $season['id'], $studentId, 'evaluation_reassign', null, 'Reassigned to ' . $targetUser['display_name']);
    json_out(array('success' => true, 'studentId' => $studentId, 'evaluatedBy' => $targetUser['display_name']));
}

// Normal save: status and/or note
$hasStatus = array_key_exists('status', $body);
$hasNote = array_key_exists('note', $body);
if (!$hasStatus && !$hasNote) fail(422, 'status or note is required.');

if ($hasStatus && !in_array($body['status'], STATUSES, true)) fail(422, 'Invalid status.');
if ($hasNote && (!is_string($body['note']) || mb_strlen($body['note']) > NOTE_MAX_LENGTH)) {
    fail(422, 'Note must be text up to ' . NOTE_MAX_LENGTH . ' characters.');
}

// Verify applicant exists in the current season and is not removed
$appCheck = $pdo->prepare('SELECT shortlisted, is_removed FROM applicants WHERE season_id = ? AND student_id = ?');
$appCheck->execute(array($season['id'], $studentId));
$appRow = $appCheck->fetch();
if (!$appRow || (int) $appRow['is_removed'] === 1) {
    fail(404, 'Applicant not found.');
}

// Board restrictions: applicant MUST be shortlisted and not already claimed by another board
if ($user['role'] === 'board') {
    if ((int) $appRow['shortlisted'] !== 1) {
        fail(403, 'Cannot evaluate: applicant is not on the viva shortlist.');
    }

    $existing = load_evaluation($season['id'], $studentId);
    if ($existing && $existing['evaluated_by'] !== null && (int) $existing['evaluated_by'] !== (int) $user['id']) {
        fail(403, 'This applicant has already been evaluated by another board.');
    }
}

$pdo->beginTransaction();
$current = load_evaluation($season['id'], $studentId);
$oldStatus = $current ? $current['status'] : 'unreviewed';
$oldNote = $current ? $current['note'] : '';
$newStatus = $hasStatus ? $body['status'] : $oldStatus;
$newNote = $hasNote ? $body['note'] : $oldNote;
$now = date('Y-m-d H:i:s');

// If unclaimed, current user claims it
$evaluatorId = $current && $current['evaluated_by'] !== null ? (int) $current['evaluated_by'] : (int) $user['id'];
$claimedAt = $current && $current['claimed_at'] !== null ? $current['claimed_at'] : $now;

$pdo->prepare(
    'INSERT INTO evaluations (season_id, student_id, status, note, evaluated_by, claimed_at, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE status = VALUES(status), note = VALUES(note),
       evaluated_by = COALESCE(evaluations.evaluated_by, VALUES(evaluated_by)),
       claimed_at = COALESCE(evaluations.claimed_at, VALUES(claimed_at)),
       updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP'
)->execute(array($season['id'], $studentId, $newStatus, $newNote, $evaluatorId, $claimedAt, $user['id']));

if ($newStatus !== $oldStatus) audit($user['id'], $season['id'], $studentId, 'status', $oldStatus, $newStatus);
if ($newNote !== $oldNote) audit($user['id'], $season['id'], $studentId, 'note', $oldNote, $newNote);
$pdo->commit();

json_out(array('success' => true, 'studentId' => $studentId, 'evaluation' => format_evaluation(load_evaluation($season['id'], $studentId), $user['role'] === 'super_admin')));
