<?php
require __DIR__ . '/_init.php';

const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MINUTES = 15;

$action = isset($_GET['action']) ? $_GET['action'] : '';

if ($action === 'me') {
    require_method('GET');
    $user = current_user();
    if (!$user) fail_unauthenticated();
    json_out(array(
        'user' => public_user($user),
        'csrfToken' => csrf_token(),
        'activeSeason' => active_season(),
    ));
}

if ($action === 'login') {
    require_method('POST');
    $body = read_json();
    $username = trim(isset($body['username']) ? (string) $body['username'] : '');
    $password = isset($body['password']) ? (string) $body['password'] : '';

    $pdo = db();
    $pdo->prepare('DELETE FROM login_attempts WHERE attempted_at < (NOW() - INTERVAL 1 DAY)')->execute();
    // Counted per IP + username: all boards may share one campus IP, so one person's
    // typos must not lock everybody out.
    $count = $pdo->prepare('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND username = ? AND attempted_at > (NOW() - INTERVAL ' . LOCKOUT_MINUTES . ' MINUTE)');
    $count->execute(array(client_ip(), $username));
    if ((int) $count->fetchColumn() >= MAX_FAILED_LOGINS) {
        fail(429, 'Too many failed attempts. Try again in ' . LOCKOUT_MINUTES . ' minutes.');
    }

    $stmt = $pdo->prepare('SELECT id, username, display_name, role, can_send_email, password_hash FROM users WHERE username = ? AND active = 1');
    $stmt->execute(array($username));
    $user = $stmt->fetch();

    if (!$user || !password_verify($password, $user['password_hash'])) {
        $pdo->prepare('INSERT INTO login_attempts (ip, username) VALUES (?, ?)')->execute(array(client_ip(), mb_substr($username, 0, 64)));
        fail(401, 'Incorrect username or password.');
    }

    $pdo->prepare('DELETE FROM login_attempts WHERE ip = ? AND username = ?')->execute(array(client_ip(), $username));
    session_regenerate_id(true);
    $_SESSION['user_id'] = (int) $user['id'];
    $_SESSION['last_seen'] = time();
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    audit((int) $user['id'], null, null, 'login');

    json_out(array(
        'user' => public_user($user),
        'csrfToken' => $_SESSION['csrf'],
        'activeSeason' => active_season(),
    ));
}

if ($action === 'logout') {
    require_method('POST');
    require_csrf();
    $_SESSION = array();
    session_destroy();
    json_out(array('success' => true));
}

fail(404, 'Unknown action');
