<?php
// Download a season's applicants + evaluations as CSV (super admin only).
require __DIR__ . '/_init.php';

require_method('GET');
$user = require_user('super_admin');
$season = isset($_GET['season']) && $_GET['season'] !== '' ? find_season($_GET['season']) : active_season();
if (!$season) fail(404, 'No season selected.');

$stmt = db()->prepare(
    'SELECT a.student_id, a.raw, a.is_removed, e.status, e.note, e.updated_at, u.display_name
     FROM applicants a
     LEFT JOIN evaluations e ON e.season_id = a.season_id AND e.student_id = a.student_id
     LEFT JOIN users u ON u.id = e.updated_by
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

// Prevent spreadsheet formula injection from applicant-supplied text
// (phone numbers like +880... and negative numbers are left alone).
function safe_cell($value) {
    $value = (string) $value;
    if ($value !== '' && (strpos("=@\t\r", $value[0]) !== false || preg_match('/^[+-][^0-9]/', $value))) {
        return "'" . $value;
    }
    return $value;
}

audit($user['id'], $season['id'], null, 'export');

$fileName = 'evaluations-' . preg_replace('/[^A-Za-z0-9_-]+/', '-', $season['name']) . '-' . date('Y-m-d') . '.csv';
header('Content-Type: text/csv; charset=utf-8');
header('Content-Disposition: attachment; filename="' . $fileName . '"');

$out = fopen('php://output', 'w');
fwrite($out, "\xEF\xBB\xBF"); // UTF-8 BOM so Excel shows Bengali/Unicode names correctly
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
