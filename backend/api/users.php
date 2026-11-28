<?php
// Manage dashboard accounts (super admin only).
require __DIR__ . '/_init.php';

$user = require_user('super_admin');
$pdo = db();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $rows = $pdo->query("SELECT id, username, display_name, role, can_send_email, active, created_at FROM users ORDER BY FIELD(role, 'super_admin', 'pr', 'board'), username")->fetchAll();
    $users = array_map(function ($row) {
        $counts = user_linked_record_counts($row['id']);
        return array(
            'id' => (int) $row['id'],
            'username' => $row['username'],
            'displayName' => $row['display_name'],
            'role' => $row['role'],
            'canSendEmail' => $row['role'] === 'super_admin' || (bool) $row['can_send_email'],
            'active' => (bool) $row['active'],
            'createdAt' => $row['created_at'],
            'canDelete' => $counts['total'] === 0,
            'linkedCounts' => $counts,
        );
    }, $rows);
    json_out(array('users' => $users));
}

require_method('POST');
$body = read_json();
$action = isset($body['action']) ? $body['action'] : '';

const ROLES = array('super_admin', 'board', 'pr');

function validate_password($password) {
    if (!is_string($password) || strlen($password) < 8) fail(422, 'Password must be at least 8 characters.');
}

function target_user($id) {
    $stmt = db()->prepare('SELECT id, username, role FROM users WHERE id = ?');
    $stmt->execute(array((int) $id));
    $row = $stmt->fetch();
    if (!$row) fail(404, 'User not found');
    return $row;
}

if ($action === 'create') {
    $username = trim(isset($body['username']) ? (string) $body['username'] : '');
    $displayName = trim(isset($body['displayName']) ? (string) $body['displayName'] : '');
    $role = isset($body['role']) && in_array($body['role'], ROLES, true) ? $body['role'] : 'board';
    if (!preg_match('/^[A-Za-z0-9_.-]{3,64}$/', $username)) fail(422, 'Username must be 3-64 characters: letters, digits, _ . -');
    validate_password(isset($body['password']) ? $body['password'] : null);

    $exists = $pdo->prepare('SELECT COUNT(*) FROM users WHERE username = ?');
    $exists->execute(array($username));
    if ((int) $exists->fetchColumn() > 0) fail(409, 'Username already taken.');

    $pdo->prepare('INSERT INTO users (username, display_name, password_hash, role) VALUES (?, ?, ?, ?)')
        ->execute(array($username, $displayName !== '' ? mb_substr($displayName, 0, 100) : $username, password_hash($body['password'], PASSWORD_DEFAULT), $role));
    audit($user['id'], null, null, 'user_create', null, $username . ' (' . $role . ')');
    json_out(array('success' => true));
}

if ($action === 'reset_password') {
    $target = target_user(isset($body['id']) ? $body['id'] : 0);
    validate_password(isset($body['password']) ? $body['password'] : null);
    $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
        ->execute(array(password_hash($body['password'], PASSWORD_DEFAULT), $target['id']));
    audit($user['id'], null, null, 'user_reset_password', null, $target['username']);
    json_out(array('success' => true));
}

if ($action === 'update') {
    $target = target_user(isset($body['id']) ? $body['id'] : 0);
    $changes = array();

    if (array_key_exists('displayName', $body)) {
        $displayName = trim((string) $body['displayName']);
        if ($displayName === '' || mb_strlen($displayName) > 100) fail(422, 'Display name must be 1-100 characters.');
        $pdo->prepare('UPDATE users SET display_name = ? WHERE id = ?')->execute(array($displayName, $target['id']));
        $changes[] = 'name: ' . $displayName;
    }

    if (array_key_exists('role', $body)) {
        $role = $body['role'];
        if (!in_array($role, ROLES, true)) fail(422, 'Invalid role.');
        // You are always an active super admin, so blocking self-demotion also
        // guarantees at least one super admin remains.
        if ((int) $target['id'] === $user['id'] && $role !== 'super_admin') fail(422, 'You cannot remove your own super admin role.');
        $pdo->prepare('UPDATE users SET role = ? WHERE id = ?')->execute(array($role, $target['id']));
        $changes[] = 'role: ' . $role;
    }

    if (array_key_exists('canSendEmail', $body)) {
        $allow = !empty($body['canSendEmail']) ? 1 : 0;
        $pdo->prepare('UPDATE users SET can_send_email = ? WHERE id = ?')->execute(array($allow, $target['id']));
        $changes[] = 'can send email: ' . ($allow ? 'yes' : 'no');
    }

    if (!$changes) fail(422, 'Nothing to update.');
    audit($user['id'], null, null, 'user_update', $target['username'], implode(', ', $changes));
    json_out(array('success' => true));
}

if ($action === 'set_active') {
    $target = target_user(isset($body['id']) ? $body['id'] : 0);
    if ((int) $target['id'] === $user['id']) fail(422, 'You cannot deactivate your own account.');
    $active = !empty($body['active']) ? 1 : 0;
    $pdo->prepare('UPDATE users SET active = ? WHERE id = ?')->execute(array($active, $target['id']));
    audit($user['id'], null, null, $active ? 'user_activate' : 'user_deactivate', null, $target['username']);
    json_out(array('success' => true));
}

if ($action === 'delete') {
    $target = target_user(isset($body['id']) ? $body['id'] : 0);
    if ((int) $target['id'] === $user['id']) fail(422, 'You cannot delete your own account.');

    $counts = user_linked_record_counts($target['id']);
    if ($counts['total'] > 0) {
        $details = array();
        if ($counts['evaluations'] > 0) $details[] = $counts['evaluations'] . ' evaluation(s)';
        if ($counts['calls'] > 0) $details[] = $counts['calls'] . ' call log(s)';
        if ($counts['emails'] > 0) $details[] = $counts['emails'] . ' email record(s)';
        fail(409, 'Cannot delete account: this user has active records (' . implode(', ', $details) . '). Deactivate the account instead.');
    }

    $pdo->prepare('DELETE FROM users WHERE id = ?')->execute(array($target['id']));
    audit($user['id'], null, null, 'user_delete', null, $target['username'] . ' (' . $target['role'] . ')');
    json_out(array('success' => true));
}

fail(400, 'Unknown action');
