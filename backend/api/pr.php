<?php
// PR workspace: shortlist, viva slots and phone calls (super admin and PR; active season only).
require __DIR__ . '/_init.php';
require_once PRIVATE_DIR . '/mail/campaigns.php';

$user = require_user(array('super_admin', 'pr'));
$pdo = db();

const CALL_OUTCOMES = array('confirmed', 'no_answer', 'call_back', 'switched_off', 'wrong_number', 'declined', 'other');
const MAX_BULK = 2000;

function pr_season() {
    $season = active_season();
    if (!$season) fail(409, 'There is no active season.');
    return $season;
}

// Student IDs from the request that belong to the active season (not removed).
function pr_student_ids($seasonId, $ids) {
    if (!is_array($ids) || !$ids) fail(422, 'Choose at least one applicant.');
    if (count($ids) > MAX_BULK) fail(422, 'Too many applicants at once.');
    $ids = array_values(array_unique(array_map('strval', $ids)));
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $stmt = db()->prepare("SELECT student_id FROM applicants WHERE season_id = ? AND is_removed = 0 AND student_id IN ($marks)");
    $stmt->execute(array_merge(array($seasonId), $ids));
    $found = $stmt->fetchAll(PDO::FETCH_COLUMN);
    if (count($found) !== count($ids)) fail(404, 'Some applicants are not in the active season. Reload the page.');
    return $found;
}

function audit_bulk($userId, $seasonId, array $ids, $action, $detail) {
    $studentId = count($ids) === 1 ? $ids[0] : null;
    $summary = count($ids) === 1 ? $detail : $detail . ' — ' . count($ids) . ' applicants: ' . implode(', ', array_slice($ids, 0, 30)) . (count($ids) > 30 ? ', …' : '');
    audit($userId, $seasonId, $studentId, $action, null, $summary);
}

function slot_out(array $s) {
    return array(
        'id' => (int) $s['id'],
        'label' => $s['label'],
        'startsAt' => $s['starts_at'],
        'endsAt' => $s['ends_at'],
        'venue' => $s['venue'],
        'capacity' => $s['capacity'] !== null ? (int) $s['capacity'] : null,
        'position' => (int) $s['position'],
    );
}

function season_slots($seasonId) {
    $stmt = db()->prepare(
        "SELECT s.*,
            (SELECT COUNT(*) FROM applicants a WHERE a.slot_id = s.id AND a.is_removed = 0) AS assigned
         FROM slots s WHERE s.season_id = ? ORDER BY s.position, s.starts_at, s.id"
    );
    $stmt->execute(array($seasonId));
    return array_map(function ($s) {
        $out = slot_out($s);
        $out['assigned'] = (int) $s['assigned'];
        return $out;
    }, $stmt->fetchAll());
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $view = isset($_GET['view']) ? $_GET['view'] : 'applicants';
    $season = active_season();
    if (!$season) json_out(array('season' => null, 'applicants' => array(), 'slots' => array(), 'campaigns' => array()));
    $info = season_upload_info($season['id']);

    if ($view === 'applicants') {
        $stmt = $pdo->prepare(
            "SELECT a.student_id, a.full_name, a.email, a.data, a.added_at, a.shortlisted, a.slot_id,
                    COALESCE(e.status, 'unreviewed') AS status
             FROM applicants a
             LEFT JOIN evaluations e ON e.season_id = a.season_id AND e.student_id = a.student_id
             WHERE a.season_id = ? AND a.is_removed = 0
             ORDER BY a.student_id"
        );
        $stmt->execute(array($season['id']));
        $rows = $stmt->fetchAll();

        // Latest call and number of calls per applicant.
        $calls = $pdo->prepare(
            "SELECT c.student_id, c.outcome, c.note, c.created_at, u.display_name, x.n
             FROM call_logs c
             JOIN (SELECT student_id, MAX(id) AS last_id, COUNT(*) AS n FROM call_logs WHERE season_id = ? GROUP BY student_id) x ON x.last_id = c.id
             LEFT JOIN users u ON u.id = c.user_id"
        );
        $calls->execute(array($season['id']));
        $lastCall = array();
        foreach ($calls->fetchAll() as $c) $lastCall[$c['student_id']] = $c;

        $emails = $pdo->prepare("SELECT campaign_id, student_id, status FROM email_messages WHERE season_id = ? AND campaign_id IS NOT NULL AND status <> 'draft'");
        $emails->execute(array($season['id']));
        $emailMap = array();
        foreach ($emails->fetchAll() as $m) $emailMap[$m['student_id']][(int) $m['campaign_id']] = $m['status'];

        $campaigns = $pdo->prepare('SELECT id, name FROM email_campaigns WHERE season_id = ? ORDER BY created_at, id');
        $campaigns->execute(array($season['id']));

        $applicants = array();
        foreach ($rows as $row) {
            $data = json_decode($row['data'], true) ?: array();
            $call = isset($lastCall[$row['student_id']]) ? $lastCall[$row['student_id']] : null;
            $applicants[] = array(
                'studentId' => $row['student_id'],
                'name' => $row['full_name'],
                'department' => isset($data['department']) ? $data['department'] : '',
                'phone' => isset($data['contactNumber']) ? $data['contactNumber'] : '',
                'email' => $row['email'],
                'isNew' => is_new_applicant($row['added_at'], $info),
                'shortlisted' => (bool) $row['shortlisted'],
                'slotId' => $row['slot_id'] !== null ? (int) $row['slot_id'] : null,
                'status' => $row['status'],
                'callCount' => $call ? (int) $call['n'] : 0,
                'lastCall' => $call ? array('outcome' => $call['outcome'], 'note' => $call['note'], 'by' => $call['display_name'], 'at' => $call['created_at']) : null,
                'emails' => isset($emailMap[$row['student_id']]) ? $emailMap[$row['student_id']] : new stdClass(),
            );
        }

        json_out(array(
            'season' => $season,
            'applicants' => $applicants,
            'slots' => season_slots($season['id']),
            'campaigns' => array_map(function ($c) {
                return array('id' => (int) $c['id'], 'name' => $c['name']);
            }, $campaigns->fetchAll()),
        ));
    }

    if ($view === 'calls') {
        $studentId = isset($_GET['studentId']) ? (string) $_GET['studentId'] : '';
        $stmt = $pdo->prepare(
            'SELECT c.id, c.outcome, c.note, c.created_at, u.display_name
             FROM call_logs c LEFT JOIN users u ON u.id = c.user_id
             WHERE c.season_id = ? AND c.student_id = ? ORDER BY c.id DESC'
        );
        $stmt->execute(array($season['id'], $studentId));
        json_out(array('calls' => array_map(function ($c) {
            return array('id' => (int) $c['id'], 'outcome' => $c['outcome'], 'note' => $c['note'], 'at' => $c['created_at'], 'by' => $c['display_name']);
        }, $stmt->fetchAll())));
    }

    fail(400, 'Unknown view');
}

require_method('POST');
$body = read_json();
$action = isset($body['action']) ? $body['action'] : '';
$season = pr_season();

if ($action === 'shortlist') {
    $ids = pr_student_ids($season['id'], isset($body['studentIds']) ? $body['studentIds'] : null);
    $value = !empty($body['shortlisted']) ? 1 : 0;
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $pdo->prepare("UPDATE applicants SET shortlisted = ? WHERE season_id = ? AND student_id IN ($marks)")
        ->execute(array_merge(array($value, $season['id']), $ids));
    audit_bulk($user['id'], $season['id'], $ids, $value ? 'shortlist_add' : 'shortlist_remove', $value ? 'Shortlisted' : 'Removed from shortlist');
    json_out(array('success' => true, 'count' => count($ids)));
}

if ($action === 'log_call') {
    $ids = pr_student_ids($season['id'], isset($body['studentIds']) ? $body['studentIds'] : (isset($body['studentId']) ? array($body['studentId']) : null));
    $outcome = isset($body['outcome']) ? (string) $body['outcome'] : '';
    if (!in_array($outcome, CALL_OUTCOMES, true)) fail(422, 'Choose what happened on the call.');
    $note = trim(isset($body['note']) ? (string) $body['note'] : '');
    if (mb_strlen($note) > 1000) fail(422, 'Note is too long (max 1000 characters).');

    $insert = $pdo->prepare('INSERT INTO call_logs (season_id, student_id, user_id, outcome, note) VALUES (?, ?, ?, ?, ?)');
    foreach ($ids as $id) $insert->execute(array($season['id'], $id, $user['id'], $outcome, $note));
    audit_bulk($user['id'], $season['id'], $ids, 'call', $outcome . ($note !== '' ? ': ' . $note : ''));
    json_out(array('success' => true, 'count' => count($ids)));
}

// ---------- Slots ----------

function find_slot($seasonId, $id) {
    $stmt = db()->prepare('SELECT * FROM slots WHERE id = ? AND season_id = ?');
    $stmt->execute(array((int) $id, $seasonId));
    $slot = $stmt->fetch();
    if (!$slot) fail(404, 'Slot not found. Reload the page.');
    return $slot;
}

// "2026-10-10 10:00" style input -> "Y-m-d H:i:s", null when empty.
function parse_datetime($value, $field) {
    $value = trim((string) $value);
    if ($value === '') return null;
    $time = strtotime(str_replace('T', ' ', $value));
    if ($time === false) fail(422, "$field is not a valid date and time.");
    return date('Y-m-d H:i:s', $time);
}

if ($action === 'save_slot') {
    $label = trim(isset($body['label']) ? (string) $body['label'] : '');
    if ($label === '' || mb_strlen($label) > 100) fail(422, 'Slot name is required (max 100 characters).');
    $startsAt = parse_datetime(isset($body['startsAt']) ? $body['startsAt'] : '', 'Start');
    $endsAt = parse_datetime(isset($body['endsAt']) ? $body['endsAt'] : '', 'End');
    if ($startsAt && $endsAt && $endsAt <= $startsAt) fail(422, 'The slot must end after it starts.');
    $venue = mb_substr(trim(isset($body['venue']) ? (string) $body['venue'] : ''), 0, 150);
    $capacity = isset($body['capacity']) && $body['capacity'] !== '' && $body['capacity'] !== null ? max(0, (int) $body['capacity']) : null;

    if (!empty($body['id'])) {
        $slot = find_slot($season['id'], $body['id']);
        $pdo->prepare('UPDATE slots SET label = ?, starts_at = ?, ends_at = ?, venue = ?, capacity = ? WHERE id = ?')
            ->execute(array($label, $startsAt, $endsAt, $venue, $capacity, $slot['id']));
        audit($user['id'], $season['id'], null, 'slot_update', $slot['label'], $label);
        json_out(array('success' => true, 'id' => (int) $slot['id']));
    }
    $position = (int) $pdo->query('SELECT COALESCE(MAX(position), 0) + 1 FROM slots WHERE season_id = ' . (int) $season['id'])->fetchColumn();
    $pdo->prepare('INSERT INTO slots (season_id, label, starts_at, ends_at, venue, capacity, position) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute(array($season['id'], $label, $startsAt, $endsAt, $venue, $capacity, $position));
    audit($user['id'], $season['id'], null, 'slot_create', null, $label);
    json_out(array('success' => true, 'id' => (int) $pdo->lastInsertId()));
}

if ($action === 'delete_slot') {
    $slot = find_slot($season['id'], isset($body['id']) ? $body['id'] : 0);
    // Applicants in it simply become "no slot" (foreign key ON DELETE SET NULL).
    $pdo->prepare('DELETE FROM slots WHERE id = ?')->execute(array($slot['id']));
    audit($user['id'], $season['id'], null, 'slot_delete', $slot['label'], null);
    json_out(array('success' => true));
}

// Quickly create N back-to-back slots, e.g. 6 slots of 60 minutes from 10:00 with 10-minute gaps.
if ($action === 'generate_slots') {
    $count = isset($body['count']) ? (int) $body['count'] : 0;
    $minutes = isset($body['minutesPerSlot']) ? (int) $body['minutesPerSlot'] : 0;
    $gap = isset($body['gapMinutes']) ? max(0, (int) $body['gapMinutes']) : 0;
    if ($count < 1 || $count > 100) fail(422, 'Number of slots must be between 1 and 100.');
    if ($minutes < 5 || $minutes > 600) fail(422, 'Minutes per slot must be between 5 and 600.');
    $start = parse_datetime(isset($body['firstStart']) ? $body['firstStart'] : '', 'First slot start');
    if (!$start) fail(422, 'Enter when the first slot starts.');
    $venue = mb_substr(trim(isset($body['venue']) ? (string) $body['venue'] : ''), 0, 150);
    $capacity = isset($body['capacity']) && $body['capacity'] !== '' ? max(0, (int) $body['capacity']) : null;
    $prefix = trim(isset($body['labelPrefix']) ? (string) $body['labelPrefix'] : '') ?: 'Slot';

    $existing = (int) $pdo->query('SELECT COUNT(*) FROM slots WHERE season_id = ' . (int) $season['id'])->fetchColumn();
    $position = (int) $pdo->query('SELECT COALESCE(MAX(position), 0) FROM slots WHERE season_id = ' . (int) $season['id'])->fetchColumn();
    $insert = $pdo->prepare('INSERT INTO slots (season_id, label, starts_at, ends_at, venue, capacity, position) VALUES (?, ?, ?, ?, ?, ?, ?)');
    $t = strtotime($start);
    for ($i = 1; $i <= $count; $i++) {
        $end = $t + $minutes * 60;
        $insert->execute(array($season['id'], mb_substr($prefix . ' ' . ($existing + $i), 0, 100), date('Y-m-d H:i:s', $t), date('Y-m-d H:i:s', $end), $venue, $capacity, ++$position));
        $t = $end + $gap * 60;
    }
    audit($user['id'], $season['id'], null, 'slot_create', null, "$count slots generated");
    json_out(array('success' => true, 'created' => $count));
}

if ($action === 'assign') {
    $ids = pr_student_ids($season['id'], isset($body['studentIds']) ? $body['studentIds'] : null);
    $slot = !empty($body['slotId']) ? find_slot($season['id'], $body['slotId']) : null;
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $pdo->prepare("UPDATE applicants SET slot_id = ? WHERE season_id = ? AND student_id IN ($marks)")
        ->execute(array_merge(array($slot ? $slot['id'] : null, $season['id']), $ids));
    audit_bulk($user['id'], $season['id'], $ids, 'slot_assign', $slot ? 'Moved to ' . $slot['label'] : 'Removed from slot');
    json_out(array('success' => true, 'count' => count($ids)));
}

// Divide applicants (sorted by student ID) across slots: evenly, or filling each slot to capacity.
if ($action === 'distribute') {
    $ids = pr_student_ids($season['id'], isset($body['studentIds']) ? $body['studentIds'] : null);
    sort($ids, SORT_STRING);
    $slotIds = isset($body['slotIds']) && is_array($body['slotIds']) ? $body['slotIds'] : array();
    if (!$slotIds) fail(422, 'Choose at least one slot.');
    $slots = array();
    foreach ($slotIds as $slotId) $slots[] = find_slot($season['id'], $slotId);
    usort($slots, function ($a, $b) {
        return array((int) $a['position'], (int) $a['id']) <=> array((int) $b['position'], (int) $b['id']);
    });
    $mode = isset($body['mode']) && $body['mode'] === 'fill_capacity' ? 'fill_capacity' : 'equal';

    $plan = array();
    $offset = 0;
    $n = count($ids);
    $k = count($slots);
    foreach ($slots as $i => $slot) {
        if ($mode === 'equal') {
            $take = intdiv($n, $k) + ($i < $n % $k ? 1 : 0);
        } else {
            $take = $slot['capacity'] === null ? $n - $offset : (int) $slot['capacity'];
        }
        $take = max(0, min($take, $n - $offset));
        $plan[] = array('slotId' => (int) $slot['id'], 'label' => $slot['label'], 'studentIds' => array_slice($ids, $offset, $take));
        $offset += $take;
    }
    $unassigned = array_slice($ids, $offset);

    if (!empty($body['dryRun'])) json_out(array('dryRun' => true, 'plan' => $plan, 'unassigned' => $unassigned));

    $pdo->beginTransaction();
    $update = $pdo->prepare('UPDATE applicants SET slot_id = ? WHERE season_id = ? AND student_id = ?');
    foreach ($plan as $part) {
        foreach ($part['studentIds'] as $id) $update->execute(array($part['slotId'], $season['id'], $id));
    }
    audit($user['id'], $season['id'], null, 'slot_distribute', null, implode(', ', array_map(function ($p) {
        return $p['label'] . ': ' . count($p['studentIds']);
    }, $plan)) . ($unassigned ? ' (' . count($unassigned) . ' left without a slot)' : ''));
    $pdo->commit();
    json_out(array('success' => true, 'plan' => $plan, 'unassigned' => $unassigned));
}

fail(400, 'Unknown action');
