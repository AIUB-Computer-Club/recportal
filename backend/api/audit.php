<?php
// Activity log (super admin only). Newest first, 100 per page; pass ?before=<id> for older entries.
require __DIR__ . '/_init.php';

require_method('GET');
require_user('super_admin');

const AUDIT_PAGE_SIZE = 100;
const AUDIT_VALUE_PREVIEW = 300;

$where = array();
$params = array();
$filters = array(
    'season' => 'a.season_id = ?',
    'user' => 'a.user_id = ?',
    'action' => 'a.action = ?',
    'student' => 'a.student_id = ?',
    'before' => 'a.id < ?',
);
foreach ($filters as $key => $clause) {
    if (isset($_GET[$key]) && $_GET[$key] !== '') {
        $where[] = $clause;
        $params[] = $_GET[$key];
    }
}

$sql = 'SELECT a.id, a.created_at, a.action, a.student_id, a.old_value, a.new_value,
               a.user_id, u.display_name AS user_name, a.season_id, s.name AS season_name
        FROM audit_log a
        LEFT JOIN users u ON u.id = a.user_id
        LEFT JOIN seasons s ON s.id = a.season_id'
    . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
    . ' ORDER BY a.id DESC LIMIT ' . (AUDIT_PAGE_SIZE + 1);
$stmt = db()->prepare($sql);
$stmt->execute($params);
$rows = $stmt->fetchAll();

$hasMore = count($rows) > AUDIT_PAGE_SIZE;
$rows = array_slice($rows, 0, AUDIT_PAGE_SIZE);

$preview = function ($value) {
    if ($value === null) return null;
    return mb_strlen($value) > AUDIT_VALUE_PREVIEW ? mb_substr($value, 0, AUDIT_VALUE_PREVIEW) . '…' : $value;
};

$entries = array_map(function ($row) use ($preview) {
    return array(
        'id' => (int) $row['id'],
        'at' => $row['created_at'],
        'action' => $row['action'],
        'studentId' => $row['student_id'],
        'oldValue' => $preview($row['old_value']),
        'newValue' => $preview($row['new_value']),
        'userId' => $row['user_id'] !== null ? (int) $row['user_id'] : null,
        'userName' => $row['user_name'],
        'seasonId' => $row['season_id'] !== null ? (int) $row['season_id'] : null,
        'seasonName' => $row['season_name'],
    );
}, $rows);

$actions = db()->query('SELECT DISTINCT action FROM audit_log ORDER BY action')->fetchAll(PDO::FETCH_COLUMN);

json_out(array('entries' => $entries, 'hasMore' => $hasMore, 'actions' => $actions));
