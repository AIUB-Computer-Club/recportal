<?php
require __DIR__ . '/_init.php';

$user = require_user('super_admin');
$pdo = db();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $rows = $pdo->query(
        "SELECT s.id, s.name, s.is_active, s.source_file_name, s.last_uploaded_at, s.created_at,
            (SELECT COUNT(*) FROM applicants a WHERE a.season_id = s.id AND a.is_removed = 0) AS applicant_count,
            (SELECT COUNT(*) FROM evaluations e
               JOIN applicants a ON a.season_id = e.season_id AND a.student_id = e.student_id AND a.is_removed = 0
             WHERE e.season_id = s.id AND e.status <> 'unreviewed') AS evaluated_count
         FROM seasons s ORDER BY s.created_at DESC, s.id DESC"
    )->fetchAll();

    $seasons = array_map(function ($row) {
        return array(
            'id' => (int) $row['id'],
            'name' => $row['name'],
            'isActive' => (bool) $row['is_active'],
            'sourceFileName' => $row['source_file_name'],
            'lastUploadedAt' => $row['last_uploaded_at'],
            'createdAt' => $row['created_at'],
            'applicantCount' => (int) $row['applicant_count'],
            'evaluatedCount' => (int) $row['evaluated_count'],
        );
    }, $rows);
    json_out(array('seasons' => $seasons));
}

require_method('POST');
$body = read_json();
$action = isset($body['action']) ? $body['action'] : '';

if ($action === 'create') {
    $name = trim(isset($body['name']) ? (string) $body['name'] : '');
    if ($name === '' || mb_strlen($name) > 64) fail(422, 'Season name is required (max 64 characters).');
    $exists = $pdo->prepare('SELECT COUNT(*) FROM seasons WHERE name = ?');
    $exists->execute(array($name));
    if ((int) $exists->fetchColumn() > 0) fail(409, 'A season with this name already exists.');

    $pdo->prepare('INSERT INTO seasons (name) VALUES (?)')->execute(array($name));
    $id = (int) $pdo->lastInsertId();
    audit($user['id'], $id, null, 'season_create', null, $name);
    json_out(array('success' => true, 'id' => $id));
}

if ($action === 'activate') {
    $season = find_season(isset($body['id']) ? $body['id'] : 0);
    $pdo->beginTransaction();
    $pdo->exec('UPDATE seasons SET is_active = 0');
    $pdo->prepare('UPDATE seasons SET is_active = 1 WHERE id = ?')->execute(array($season['id']));
    audit($user['id'], $season['id'], null, 'season_activate', null, $season['name']);
    $pdo->commit();
    json_out(array('success' => true));
}

if ($action === 'delete') {
    $season = find_season(isset($body['id']) ? $body['id'] : 0);
    $active = active_season();
    if ($active && $active['id'] === $season['id']) fail(409, 'Deactivate this season before deleting it.');
    $confirmName = isset($body['confirmName']) ? (string) $body['confirmName'] : '';
    if ($confirmName !== $season['name']) fail(422, 'Type the season name exactly to confirm.');

    // Applicants, evaluations and emails are removed by ON DELETE CASCADE.
    $pdo->prepare('DELETE FROM seasons WHERE id = ?')->execute(array($season['id']));
    audit($user['id'], null, null, 'season_delete', $season['name'], null);
    json_out(array('success' => true));
}

if ($action === 'deactivate') {
    $pdo->exec('UPDATE seasons SET is_active = 0');
    audit($user['id'], null, null, 'season_deactivate_all');
    json_out(array('success' => true));
}

fail(400, 'Unknown action');
