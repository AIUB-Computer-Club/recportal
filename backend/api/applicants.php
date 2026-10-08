<?php
require __DIR__ . '/_init.php';
require_once PRIVATE_DIR . '/mail/campaigns.php';

const MAX_APPLICANTS_PER_UPLOAD = 2000;

$pdo = db();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $user = require_user();
    $season = season_for_request($user);
    if (!$season) json_out(array('season' => null, 'applicants' => array()));

    $info = season_upload_info($season['id']);
    $stmt = $pdo->prepare('SELECT data, added_at FROM applicants WHERE season_id = ? AND is_removed = 0 ORDER BY position, id');
    $stmt->execute(array($season['id']));
    $applicants = array();
    foreach ($stmt->fetchAll() as $row) {
        $applicant = json_decode($row['data'], true);
        $applicant['isNew'] = is_new_applicant($row['added_at'], $info);
        $applicants[] = $applicant;
    }
    json_out(array('season' => $season, 'applicants' => $applicants));
}

// POST: upload / update a season's applicant list (super admin only).
require_method('POST');
$user = require_user('super_admin');
$body = read_json();

$season = find_season(isset($body['seasonId']) ? $body['seasonId'] : 0);
$dryRun = !empty($body['dryRun']);
// add: add new applicants and update existing ones; nobody is removed (a file with only new rows is fine).
// replace: the file is the complete list; applicants missing from it are hidden (evaluations kept).
$mode = isset($body['mode']) && $body['mode'] === 'replace' ? 'replace' : 'add';
$fileName = mb_substr(trim(isset($body['fileName']) ? (string) $body['fileName'] : ''), 0, 255);
$incoming = isset($body['applicants']) && is_array($body['applicants']) ? $body['applicants'] : null;

if ($incoming === null || count($incoming) === 0) fail(422, 'No applicants in upload.');
if (count($incoming) > MAX_APPLICANTS_PER_UPLOAD) fail(422, 'Too many rows (max ' . MAX_APPLICANTS_PER_UPLOAD . ').');

// Validate rows: every row needs a student ID, and IDs must be unique within the file.
$valid = array();
$rejected = array();
foreach (array_values($incoming) as $i => $item) {
    $rowNumber = is_array($item) && isset($item['_index']) ? (int) $item['_index'] : $i + 1;
    if (!is_array($item)) {
        $rejected[] = array('row' => $rowNumber, 'id' => '', 'reason' => 'Malformed row');
        continue;
    }
    $studentId = trim(isset($item['id']) ? (string) $item['id'] : '');
    if ($studentId === '') {
        $rejected[] = array('row' => $rowNumber, 'id' => '', 'reason' => 'Missing student ID');
        continue;
    }
    if (strlen($studentId) > 32) {
        $rejected[] = array('row' => $rowNumber, 'id' => $studentId, 'reason' => 'Student ID too long');
        continue;
    }
    if (isset($valid[$studentId])) {
        $rejected[] = array('row' => $rowNumber, 'id' => $studentId, 'reason' => 'Duplicate student ID (first occurrence kept)');
        continue;
    }

    $raw = isset($item['_raw']) && is_array($item['_raw']) ? $item['_raw'] : array();
    unset($item['_raw']);
    $item['id'] = $studentId;
    $valid[$studentId] = array(
        'position' => count($valid),
        'fullName' => mb_substr(isset($item['fullName']) ? (string) $item['fullName'] : '', 0, 255),
        'email' => mb_substr(isset($item['email']) ? (string) $item['email'] : '', 0, 255),
        'data' => json_encode($item, JSON_FLAGS),
        'raw' => json_encode($raw, JSON_FLAGS),
    );
}

// Compare with what is already stored for this season.
$stmt = $pdo->prepare('SELECT student_id, is_removed, position FROM applicants WHERE season_id = ?');
$stmt->execute(array($season['id']));
$existing = array();
$existingPosition = array();
$maxPosition = -1;
foreach ($stmt->fetchAll() as $row) {
    $existing[$row['student_id']] = (bool) $row['is_removed'];
    $existingPosition[$row['student_id']] = (int) $row['position'];
    $maxPosition = max($maxPosition, (int) $row['position']);
}

// In add mode existing applicants keep their place and new ones go to the end, in file order.
if ($mode === 'add') {
    foreach ($valid as $studentId => $row) {
        $valid[$studentId]['position'] = isset($existingPosition[$studentId]) ? $existingPosition[$studentId] : ++$maxPosition;
    }
}

$added = 0;
$updated = 0;
$restored = 0;
foreach ($valid as $studentId => $_) {
    if (!array_key_exists($studentId, $existing)) $added++;
    elseif ($existing[$studentId]) $restored++;
    else $updated++;
}
$removed = 0;
if ($mode === 'replace') {
    foreach ($existing as $studentId => $isRemoved) {
        if (!$isRemoved && !isset($valid[$studentId])) $removed++;
    }
}

$summary = array(
    'mode' => $mode,
    'added' => $added,
    'updated' => $updated,
    'restored' => $restored,
    'removed' => $removed,
    'total' => count($valid),
    'rejectedRows' => $rejected,
);

if ($dryRun) json_out(array('dryRun' => true) + $summary);
if (count($valid) === 0) fail(422, 'No valid rows to import.', $summary);

// Apply. In replace mode everything is marked removed first and the upsert un-removes the rows
// in this file. Evaluations and emails are keyed by (season, student ID) and are never touched.
// added_at is only set on first insert, so "new in the latest upload" = added_at equals the upload time.
$now = date('Y-m-d H:i:s');
$pdo->beginTransaction();
if ($mode === 'replace') {
    $pdo->prepare('UPDATE applicants SET is_removed = 1 WHERE season_id = ?')->execute(array($season['id']));
}
$upsert = $pdo->prepare(
    'INSERT INTO applicants (season_id, student_id, position, full_name, email, data, raw, is_removed, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
     ON DUPLICATE KEY UPDATE position = VALUES(position), full_name = VALUES(full_name), email = VALUES(email),
       data = VALUES(data), raw = VALUES(raw), is_removed = 0'
);
foreach ($valid as $studentId => $row) {
    $upsert->execute(array($season['id'], $studentId, $row['position'], $row['fullName'], $row['email'], $row['data'], $row['raw'], $now));
}
$pdo->prepare('UPDATE seasons SET source_file_name = ?, last_uploaded_at = ? WHERE id = ?')
    ->execute(array($fileName !== '' ? $fileName : null, $now, $season['id']));
audit($user['id'], $season['id'], null, 'applicants_upload', null,
    json_encode(array('file' => $fileName, 'mode' => $mode, 'added' => $added, 'updated' => $updated, 'restored' => $restored, 'removed' => $removed, 'rejected' => count($rejected))));
$pdo->commit();

json_out(array('success' => true) + $summary);
