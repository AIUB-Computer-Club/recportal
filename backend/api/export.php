<?php
// CSV downloads: season applicants + evaluations (super admin), or email tracking (super admin, PR).
require __DIR__ . '/_init.php';

require_method('GET');
// PR may download email tracking; the evaluations export stays super-admin only (checked below).
$user = require_user(array('super_admin', 'pr'));

// Prevent spreadsheet formula injection from applicant-supplied text
// (phone numbers like +880... and negative numbers are left alone).
function safe_cell($value) {
    $value = (string) $value;
    if ($value !== '' && (strpos("=@\t\r", $value[0]) !== false || preg_match('/^[+-][^0-9]/', $value))) {
        return "'" . $value;
    }
    return $value;
}

function start_csv_download($fileName) {
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . preg_replace('/[^A-Za-z0-9_.-]+/', '-', $fileName) . '"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF"); // UTF-8 BOM so Excel shows Bengali/Unicode names correctly
    return $out;
}

// ?type=emails&campaign=ID — delivery tracking for one email campaign.
if (isset($_GET['type']) && $_GET['type'] === 'emails') {
    $stmt = db()->prepare('SELECT c.id, c.name, c.season_id, s.name AS season_name FROM email_campaigns c JOIN seasons s ON s.id = c.season_id WHERE c.id = ?');
    $stmt->execute(array(isset($_GET['campaign']) ? (int) $_GET['campaign'] : 0));
    $campaign = $stmt->fetch();
    if (!$campaign) fail(404, 'Email not found');

    $messages = db()->prepare(
        "SELECT student_id, to_name, to_email, status, subject, attempts, queued_at, sent_at, bounced_at, bounce_reason, last_error
         FROM email_messages WHERE campaign_id = ? AND status <> 'draft' ORDER BY id"
    );
    $messages->execute(array($campaign['id']));
    audit($user['id'], (int) $campaign['season_id'], null, 'email_export', null, $campaign['name']);

    $out = start_csv_download('emails-' . $campaign['season_name'] . '-' . $campaign['name'] . '-' . date('Y-m-d') . '.csv');
    fputcsv($out, array('Student ID', 'Name', 'Email', 'Status', 'Subject', 'Attempts', 'Queued At', 'Sent At', 'Bounced At', 'Problem'));
    foreach ($messages->fetchAll() as $m) {
        fputcsv($out, array(
            $m['student_id'], safe_cell($m['to_name']), safe_cell($m['to_email']), $m['status'], safe_cell($m['subject']),
            $m['attempts'], $m['queued_at'], $m['sent_at'], $m['bounced_at'], safe_cell($m['bounce_reason'] ?: $m['last_error']),
        ));
    }
    fclose($out);
    exit;
}
if (!is_super_admin($user)) fail(403, 'Not allowed');
$season = isset($_GET['season']) && $_GET['season'] !== '' ? find_season($_GET['season']) : active_season();
if (!$season) fail(404, 'No season selected.');

$stmt = db()->prepare(
    'SELECT a.student_id, a.raw, a.is_removed, e.status, e.note, e.updated_at, u.display_name
     FROM applicants a
     LEFT JOIN evaluations e ON e.season_id = a.season_id AND e.student_id = a.student_id
     LEFT JOIN users u ON u.id = COALESCE(e.evaluated_by, e.updated_by)
     WHERE a.season_id = ?
     ORDER BY a.is_removed, a.position, a.id'
);
$stmt->execute(array($season['id']));
$rows = $stmt->fetchAll();

// Original CSV headers, in first-seen order across all rows.
$headers = array();
foreach ($rows as $i => $row) {
    $raw = json_decode($row['raw'], true);
    $rows[$i]['raw'] = is_array($raw) ? $raw : array();
    foreach (array_keys($rows[$i]['raw']) as $key) $headers[$key] = true;
}
$headers = array_keys($headers);

audit($user['id'], $season['id'], null, 'export');

$out = start_csv_download('evaluations-' . $season['name'] . '-' . date('Y-m-d') . '.csv');
fputcsv($out, array_merge($headers, array('Status', 'Note', 'Evaluated By', 'Evaluated At', 'Removed From Latest Upload')));
foreach ($rows as $row) {
    $line = array();
    foreach ($headers as $key) $line[] = safe_cell(isset($row['raw'][$key]) ? $row['raw'][$key] : '');
    $line[] = $row['status'] !== null ? $row['status'] : 'unreviewed';
    $line[] = safe_cell($row['note'] !== null ? $row['note'] : '');
    $line[] = $row['display_name'] !== null ? $row['display_name'] : '';
    $line[] = $row['updated_at'] !== null ? $row['updated_at'] : '';
    $line[] = $row['is_removed'] ? 'yes' : '';
    fputcsv($out, $line);
}
fclose($out);
