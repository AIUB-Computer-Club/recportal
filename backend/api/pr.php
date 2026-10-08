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

fail(400, 'Unknown action');
