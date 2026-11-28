<?php
require __DIR__ . '/_init.php';
require_once PRIVATE_DIR . '/mail/campaigns.php';

const MAX_APPLICANTS_PER_UPLOAD = 2000;

$pdo = db();

if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['view']) && $_GET['view'] === 'removed') {
    // Removed applicants of a season and what they had already been emailed (super admin).
    $user = require_user('super_admin');
    $season = find_season(isset($_GET['season']) ? $_GET['season'] : 0);
    $stmt = $pdo->prepare(
        "SELECT a.student_id, a.full_name, a.email, a.removed_at,
            (SELECT GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ', ')
               FROM email_messages m JOIN email_campaigns c ON c.id = m.campaign_id
              WHERE m.season_id = a.season_id AND m.student_id = a.student_id AND m.status IN ('sent', 'bounced')) AS emails
         FROM applicants a WHERE a.season_id = ? AND a.is_removed = 1 ORDER BY a.removed_at DESC, a.student_id"
    );
    $stmt->execute(array($season['id']));
    json_out(array('removed' => array_map(function ($r) {
        return array('studentId' => $r['student_id'], 'name' => $r['full_name'], 'email' => $r['email'], 'removedAt' => $r['removed_at'], 'emails' => $r['emails']);
    }, $stmt->fetchAll())));
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $user = require_user();
    // Board access control: Boards can NEVER download the full applicant list.
    // Enforce this before checking active season so boards always get 403.
    if ($user['role'] === 'board' && !isset($_GET['q']) && !isset($_GET['id'])) {
        fail(403, 'Boards cannot fetch the full applicant list. Please search for an applicant by name or student ID.');
    }

    $season = season_for_request($user);
    if (!$season) json_out(array('season' => null, 'applicants' => array()));

    $info = season_upload_info($season['id']);

    // Board access control: strictly limited to searching or fetching shortlisted applicants.
    if ($user['role'] === 'board') {

        // Single applicant fetch by ID
        if (isset($_GET['id'])) {
            $studentId = trim((string) $_GET['id']);
            $stmt = $pdo->prepare(
                'SELECT a.data, a.added_at, a.shortlisted, a.is_removed, s.id AS slot_id, s.label, s.starts_at, s.ends_at, s.venue, s.position AS slot_position,
                        a.call_status AS last_call
                 FROM applicants a LEFT JOIN slots s ON s.id = a.slot_id
                 WHERE a.season_id = ? AND a.student_id = ?'
            );
            $stmt->execute(array($season['id'], $studentId));
            $row = $stmt->fetch();

            if (!$row || $row['is_removed'] || !$row['shortlisted']) {
                fail(404, 'Applicant not found or not on the viva shortlist.');
            }

            $applicant = json_decode($row['data'], true);
            unset($applicant['email'], $applicant['phone'], $applicant['contactNumber'], $applicant['emergencyContact']);
            $applicant['isNew'] = is_new_applicant($row['added_at'], $info);
            $applicant['slot'] = $row['slot_id'] ? array(
                'id' => (int) $row['slot_id'],
                'label' => $row['label'],
                'startsAt' => $row['starts_at'],
                'endsAt' => $row['ends_at'],
                'venue' => $row['venue'],
                'position' => (int) $row['slot_position'],
            ) : null;
            $applicant['phoneConfirmed'] = $row['last_call'] === 'confirmed';

            json_out(array('season' => $season, 'applicant' => $applicant));
        }

        // Search shortlisted applicants
        $q = trim((string) $_GET['q']);
        if (mb_strlen($q) < 3 && !preg_match('/^\d{2}/', $q)) {
            fail(422, 'Search query must be at least 3 characters or start with student batch.');
        }

        audit($user['id'], $season['id'], null, 'search_applicants', null, mb_substr($q, 0, 50));

        $like = '%' . $q . '%';
        $stmt = $pdo->prepare(
            'SELECT a.data, a.added_at, s.id AS slot_id, s.label, s.starts_at, s.ends_at, s.venue, s.position AS slot_position,
                    a.call_status AS last_call
             FROM applicants a LEFT JOIN slots s ON s.id = a.slot_id
             WHERE a.season_id = ? AND a.is_removed = 0 AND a.shortlisted = 1
               AND (a.student_id LIKE ? OR a.full_name LIKE ?)
             ORDER BY a.position, a.id
             LIMIT 10'
        );
        $stmt->execute(array($season['id'], $like, $like));
        $applicants = array();
        foreach ($stmt->fetchAll() as $row) {
            $applicant = json_decode($row['data'], true);
            unset($applicant['email'], $applicant['phone'], $applicant['contactNumber'], $applicant['emergencyContact']);
            $applicant['isNew'] = is_new_applicant($row['added_at'], $info);
            $applicant['slot'] = $row['slot_id'] ? array(
                'id' => (int) $row['slot_id'],
                'label' => $row['label'],
                'startsAt' => $row['starts_at'],
                'endsAt' => $row['ends_at'],
                'venue' => $row['venue'],
                'position' => (int) $row['slot_position'],
            ) : null;
            $applicant['phoneConfirmed'] = $row['last_call'] === 'confirmed';
            $applicants[] = $applicant;
        }

        json_out(array('season' => $season, 'applicants' => $applicants, 'shortlistActive' => true));
    }

    // Super admin and PR: Full applicant list
    $count = $pdo->prepare('SELECT COUNT(*) FROM applicants WHERE season_id = ? AND is_removed = 0 AND shortlisted = 1');
    $count->execute(array($season['id']));
    $shortlistActive = (int) $count->fetchColumn() > 0;

    $stmt = $pdo->prepare(
        'SELECT a.data, a.added_at, s.id AS slot_id, s.label, s.starts_at, s.ends_at, s.venue, s.position AS slot_position,
                a.call_status AS last_call
         FROM applicants a LEFT JOIN slots s ON s.id = a.slot_id
         WHERE a.season_id = ? AND a.is_removed = 0' . ($shortlistActive ? ' AND a.shortlisted = 1' : '') . '
         ORDER BY a.position, a.id'
    );
    $stmt->execute(array($season['id']));
    $applicants = array();
    foreach ($stmt->fetchAll() as $row) {
        $applicant = json_decode($row['data'], true);
        $applicant['isNew'] = is_new_applicant($row['added_at'], $info);
        $applicant['slot'] = $row['slot_id'] ? array(
            'id' => (int) $row['slot_id'],
            'label' => $row['label'],
            'startsAt' => $row['starts_at'],
            'endsAt' => $row['ends_at'],
            'venue' => $row['venue'],
            'position' => (int) $row['slot_position'],
        ) : null;
        $applicant['phoneConfirmed'] = $row['last_call'] === 'confirmed';
        $applicants[] = $applicant;
    }

    // A removed applicant is returned only when asked for by exact ID, so boards can tell
    // "removed from the list" apart from "not found".
    $removed = null;
    if (isset($_GET['lookup']) && $_GET['lookup'] !== '') {
        $r = $pdo->prepare('SELECT student_id, full_name, removed_at FROM applicants WHERE season_id = ? AND is_removed = 1 AND student_id = ?');
        $r->execute(array($season['id'], (string) $_GET['lookup']));
        $hit = $r->fetch();
        if ($hit) $removed = array('studentId' => $hit['student_id'], 'name' => $hit['full_name'], 'removedAt' => $hit['removed_at']);
    }
    json_out(array('season' => $season, 'applicants' => $applicants, 'shortlistActive' => $shortlistActive, 'removedMatch' => $removed));
}

// POST: upload / update a season's applicant list (super admin only).
require_method('POST');
$user = require_user('super_admin');
$body = read_json();

$season = find_season(isset($body['seasonId']) ? $body['seasonId'] : 0);

// Bring removed applicants back without uploading a file. Their evaluations and emails were kept.
if (isset($body['action']) && $body['action'] === 'restore') {
    $ids = isset($body['studentIds']) && is_array($body['studentIds']) ? array_values(array_map('strval', $body['studentIds'])) : array();
    if (!$ids) fail(422, 'Choose who to restore.');
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $pdo->prepare("UPDATE applicants SET is_removed = 0, removed_at = NULL WHERE season_id = ? AND is_removed = 1 AND student_id IN ($marks)");
    $stmt->execute(array_merge(array($season['id']), $ids));
    $restored = $stmt->rowCount();
    audit($user['id'], $season['id'], count($ids) === 1 ? $ids[0] : null, 'applicants_restore', null, $restored . ' restored: ' . implode(', ', array_slice($ids, 0, 30)));
    json_out(array('success' => true, 'restored' => $restored));
}

$dryRun = !empty($body['dryRun']);
// add: add new applicants and update existing ones; nobody is removed (a file with only new rows is fine).
// replace: the file is the complete list; applicants missing from it are hidden (evaluations kept).
$mode = isset($body['mode']) && $body['mode'] === 'replace' ? 'replace' : 'add';
// Options for importing a sheet PR has already prepared.
$shortlistAll = !empty($body['shortlistAll']);
$slotsFromColumns = !empty($body['slotsFromColumns']);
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
$toRemove = array();
if ($mode === 'replace') {
    foreach ($existing as $studentId => $isRemoved) {
        if (!$isRemoved && !isset($valid[$studentId])) $toRemove[] = (string) $studentId;
    }
}
$removed = count($toRemove);

// People about to be removed who have already been emailed — shown as a warning before confirming.
$removedEmailed = array();
if ($toRemove) {
    $marks = implode(',', array_fill(0, count($toRemove), '?'));
    $stmt = $pdo->prepare(
        "SELECT m.student_id, a.full_name, GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ', ') AS emails
         FROM email_messages m
         JOIN email_campaigns c ON c.id = m.campaign_id
         JOIN applicants a ON a.season_id = m.season_id AND a.student_id = m.student_id
         WHERE m.season_id = ? AND m.status IN ('sent', 'bounced') AND m.student_id IN ($marks)
         GROUP BY m.student_id, a.full_name ORDER BY m.student_id"
    );
    $stmt->execute(array_merge(array($season['id']), $toRemove));
    foreach ($stmt->fetchAll() as $row) {
        $removedEmailed[] = array('studentId' => $row['student_id'], 'name' => $row['full_name'], 'emails' => $row['emails']);
    }
}

// Slot / Venue columns of a PR sheet, matched like email placeholders ("Viva Slot" = "vivaslot").
const SLOT_COLUMN_KEYS = array('slot', 'vivaslot', 'timeslot', 'slottime', 'vivatime', 'vivaslottime');
const VENUE_COLUMN_KEYS = array('venue', 'room', 'vivavenue', 'vivaroom');
// Start time from a PR sheet's slot text such as "10 Oct, 10:00 AM" or "Saturday 10 Oct 10:00AM".
// Returns "Y-m-d H:i:s" or null when the text is not a recognisable date and time (the label is kept either way).
function parse_slot_start($text) {
    $clean = trim(preg_replace('/\s+/', ' ', preg_replace('/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s*/i', '', str_replace(',', ' ', $text))));
    $clean = preg_replace('/(\d)\s*(am|pm)\b/i', '$1 $2', $clean);
    foreach (array('j M g:i A', 'j F g:i A', 'j M H:i', 'j F H:i', 'M j g:i A', 'j M Y g:i A', 'j F Y g:i A', 'd/m/Y H:i', 'd/m/Y g:i A', 'Y-m-d H:i') as $format) {
        $date = DateTime::createFromFormat('!' . $format, $clean);
        // PHP 8.2+ returns false when there were no problems; older versions return zero counts.
        $errors = DateTime::getLastErrors();
        if ($date && ($errors === false || ($errors['warning_count'] === 0 && $errors['error_count'] === 0))) {
            if (strpos($format, 'Y') === false) $date->setDate((int) date('Y'), (int) $date->format('n'), (int) $date->format('j'));
            return $date->format('Y-m-d H:i:s');
        }
    }
    $time = strtotime($clean);
    return $time !== false ? date('Y-m-d H:i:s', $time) : null;
}

function raw_column(array $raw, array $keys) {
    foreach ($raw as $header => $value) {
        if (in_array(placeholder_key($header), $keys, true) && trim((string) $value) !== '') return trim((string) $value);
    }
    return '';
}

$slotPairs = array(); // "label|venue" => array(label, venue)
$slotOf = array();    // student ID => "label|venue"
if ($slotsFromColumns) {
    foreach ($valid as $studentId => $row) {
        $raw = json_decode($row['raw'], true) ?: array();
        $label = mb_substr(raw_column($raw, SLOT_COLUMN_KEYS), 0, 100);
        if ($label === '') continue;
        $venue = mb_substr(raw_column($raw, VENUE_COLUMN_KEYS), 0, 150);
        $slotPairs[$label . '|' . $venue] = array($label, $venue);
        $slotOf[$studentId] = $label . '|' . $venue;
    }
}
$existingSlots = array();
$stmt = $pdo->prepare('SELECT id, label, venue FROM slots WHERE season_id = ?');
$stmt->execute(array($season['id']));
foreach ($stmt->fetchAll() as $s) $existingSlots[$s['label'] . '|' . $s['venue']] = (int) $s['id'];
$newSlotPairs = array_diff_key($slotPairs, $existingSlots);

$summary = array(
    'mode' => $mode,
    'added' => $added,
    'updated' => $updated,
    'restored' => $restored,
    'removed' => $removed,
    'removedEmailed' => $removedEmailed,
    'total' => count($valid),
    'rejectedRows' => $rejected,
    'shortlisted' => $shortlistAll ? count($valid) : 0,
    'slotsCreated' => count($newSlotPairs),
    'slotAssigned' => count($slotOf),
);

if ($dryRun) json_out(array('dryRun' => true) + $summary);
if (count($valid) === 0) fail(422, 'No valid rows to import.', $summary);

// Apply. In replace mode everything is marked removed first and the upsert un-removes the rows
// in this file. Evaluations and emails are keyed by (season, student ID) and are never touched.
// added_at is only set on first insert, so "new in the latest upload" = added_at equals the upload time.
$now = date('Y-m-d H:i:s');
$pdo->beginTransaction();
if ($toRemove) {
    $marks = implode(',', array_fill(0, count($toRemove), '?'));
    $pdo->prepare("UPDATE applicants SET is_removed = 1, removed_at = ? WHERE season_id = ? AND student_id IN ($marks)")
        ->execute(array_merge(array($now, $season['id']), $toRemove));
}
$upsert = $pdo->prepare(
    'INSERT INTO applicants (season_id, student_id, position, full_name, email, data, raw, is_removed, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
     ON DUPLICATE KEY UPDATE position = VALUES(position), full_name = VALUES(full_name), email = VALUES(email),
       data = VALUES(data), raw = VALUES(raw), is_removed = 0, removed_at = NULL'
);
foreach ($valid as $studentId => $row) {
    $upsert->execute(array($season['id'], $studentId, $row['position'], $row['fullName'], $row['email'], $row['data'], $row['raw'], $now));
}
if ($shortlistAll) {
    $ids = array_map('strval', array_keys($valid));
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $pdo->prepare("UPDATE applicants SET shortlisted = 1 WHERE season_id = ? AND student_id IN ($marks)")
        ->execute(array_merge(array($season['id']), $ids));
}
if ($slotOf) {
    $position = (int) $pdo->query('SELECT COALESCE(MAX(position), 0) FROM slots WHERE season_id = ' . (int) $season['id'])->fetchColumn();
    $insertSlot = $pdo->prepare('INSERT INTO slots (season_id, label, starts_at, venue, position) VALUES (?, ?, ?, ?, ?)');
    foreach ($newSlotPairs as $key => $pair) {
        // "10 Oct, 10:00 AM" style labels also become the slot's start time when they can be read.
        $insertSlot->execute(array($season['id'], $pair[0], parse_slot_start($pair[0]), $pair[1], ++$position));
        $existingSlots[$key] = (int) $pdo->lastInsertId();
    }
    $assign = $pdo->prepare('UPDATE applicants SET slot_id = ? WHERE season_id = ? AND student_id = ?');
    foreach ($slotOf as $studentId => $key) $assign->execute(array($existingSlots[$key], $season['id'], (string) $studentId));
}
$pdo->prepare('UPDATE seasons SET source_file_name = ?, last_uploaded_at = ? WHERE id = ?')
    ->execute(array($fileName !== '' ? $fileName : null, $now, $season['id']));
audit($user['id'], $season['id'], null, 'applicants_upload', null,
    json_encode(array('file' => $fileName, 'mode' => $mode, 'added' => $added, 'updated' => $updated, 'restored' => $restored, 'removed' => $removed, 'rejected' => count($rejected))));
$pdo->commit();

json_out(array('success' => true) + $summary);
