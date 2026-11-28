<?php
// Shared setup for every API endpoint and CLI tool. Web access to this folder is denied.

require_once __DIR__ . '/config.php';

const STATUSES = array('unreviewed', 'interviewed', 'selected', 'hold', 'rejected');
const NOTE_MAX_LENGTH = 5000;
const JSON_FLAGS = JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE;
// All timestamps are stored and shown in Bangladesh time.
const APP_TIMEZONE = 'Asia/Dhaka';
date_default_timezone_set(APP_TIMEZONE);

const PRIVATE_DIR = __DIR__;

// Optional overrides live in config.php; these are the defaults.
if (!defined('SESSION_IDLE_SECONDS')) define('SESSION_IDLE_SECONDS', 12 * 3600);
// Runtime data (sessions, mail logs, locks) sits next to private/, which every deploy replaces.
if (!defined('APP_DATA_DIR')) define('APP_DATA_DIR', dirname(__DIR__) . '/data');

function data_dir($sub = '') {
    $dir = APP_DATA_DIR . ($sub !== '' ? '/' . $sub : '');
    if (!is_dir($dir)) mkdir($dir, 0700, true);
    return $dir;
}

$sessionExpired = false;

// Command-line tools (migrate.php, create-admin.php) reuse db() without HTTP setup.
if (PHP_SAPI !== 'cli') {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: same-origin');

    set_exception_handler(function ($error) {
        // Log the real reason for the server admin, never send it to the client.
        error_log('[recruitment] ' . $error);
        if (!headers_sent()) {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
        }
        echo json_encode(array('error' => 'Server error. Please try again.'));
        exit;
    });

    // Own session folder + lifetime: the server's shared session cleaner would otherwise
    // delete sessions after ~24 idle minutes and log boards out mid-viva.
    ini_set('session.gc_maxlifetime', (string) SESSION_IDLE_SECONDS);
    ini_set('session.gc_probability', '1');
    ini_set('session.gc_divisor', '100');
    session_save_path(data_dir('sessions'));
    session_name('aiubcc_recruit');
    session_set_cookie_params(array(
        'lifetime' => 0,
        'path' => '/',
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'httponly' => true,
        'samesite' => 'Lax',
    ));
    session_start();

    if (!empty($_SESSION['user_id'])) {
        $lastSeen = isset($_SESSION['last_seen']) ? (int) $_SESSION['last_seen'] : time();
        if (time() - $lastSeen > SESSION_IDLE_SECONDS) {
            $_SESSION = array();
            session_regenerate_id(true);
            $sessionExpired = true;
        } else {
            $_SESSION['last_seen'] = time();
        }
    }
}

function db() {
    static $pdo = null;
    if ($pdo === null) {
        $pdo = new PDO(
            'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4',
            DB_USER,
            DB_PASSWORD,
            array(
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            )
        );
        $pdo->exec("SET time_zone = '+06:00'");
    }
    return $pdo;
}

function json_out($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data, JSON_FLAGS);
    exit;
}

function fail($code, $message, $extra = array()) {
    json_out(array_merge(array('error' => $message), $extra), $code);
}

function read_json() {
    $body = json_decode(file_get_contents('php://input'), true);
    if (!is_array($body)) fail(400, 'Invalid JSON body');
    return $body;
}

function require_method($method) {
    if ($_SERVER['REQUEST_METHOD'] !== $method) fail(405, 'Method not allowed');
}

function csrf_token() {
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf'];
}

function require_csrf() {
    $sent = isset($_SERVER['HTTP_X_CSRF_TOKEN']) ? $_SERVER['HTTP_X_CSRF_TOKEN'] : '';
    if (empty($_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], $sent)) {
        fail(403, 'Invalid or missing CSRF token. Reload the page.');
    }
}

// Returns the logged-in user (re-checked against the DB so deactivation is immediate) or null.
function current_user() {
    static $user = false;
    if ($user !== false) return $user;
    $user = null;
    if (!empty($_SESSION['user_id'])) {
        $stmt = db()->prepare('SELECT id, username, display_name, role, can_send_email FROM users WHERE id = ? AND active = 1');
        $stmt->execute(array($_SESSION['user_id']));
        $user = $stmt->fetch() ?: null;
        if ($user) $user['id'] = (int) $user['id'];
    }
    return $user;
}

function fail_unauthenticated() {
    global $sessionExpired;
    if ($sessionExpired) fail(401, 'Your session expired. Please sign in again.', array('reason' => 'expired'));
    fail(401, 'Not signed in');
}

// $roles: null (any signed-in user), one role, or a list of roles.
function require_user($roles = null) {
    $user = current_user();
    if (!$user) fail_unauthenticated();
    if ($roles !== null && !in_array($user['role'], (array) $roles, true)) fail(403, 'Not allowed');
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') require_csrf();
    return $user;
}

function is_super_admin($user) {
    return $user && $user['role'] === 'super_admin';
}

// Super admins always may press Send; PR accounts only when a super admin switched it on.
function can_send_email($user) {
    return is_super_admin($user) || ($user && $user['role'] === 'pr' && !empty($user['can_send_email']));
}

function require_send_permission($user) {
    if (!can_send_email($user)) fail(403, 'Your account can prepare emails and send tests, but not send to applicants. Ask a super admin to allow it.');
}

function active_season() {
    $row = db()->query('SELECT id, name FROM seasons WHERE is_active = 1 LIMIT 1')->fetch();
    if (!$row) return null;
    $row['id'] = (int) $row['id'];
    return $row;
}

function find_season($id) {
    $stmt = db()->prepare('SELECT id, name FROM seasons WHERE id = ?');
    $stmt->execute(array((int) $id));
    $row = $stmt->fetch();
    if (!$row) fail(404, 'Season not found');
    $row['id'] = (int) $row['id'];
    return $row;
}

// Board members only ever get the active season; super admin may ask for any via ?season=.
function season_for_request($user) {
    if (is_super_admin($user) && isset($_GET['season']) && $_GET['season'] !== '') {
        return find_season($_GET['season']);
    }
    return active_season();
}

function audit($userId, $seasonId, $studentId, $action, $old = null, $new = null) {
    $stmt = db()->prepare('INSERT INTO audit_log (user_id, season_id, student_id, action, old_value, new_value) VALUES (?, ?, ?, ?, ?, ?)');
    $stmt->execute(array($userId, $seasonId, $studentId, $action, $old, $new));
}

function client_ip() {
    return isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : 'unknown';
}

function public_user($user) {
    return array(
        'id' => (int) $user['id'],
        'username' => $user['username'],
        'displayName' => $user['display_name'],
        'role' => $user['role'],
        'canSendEmail' => can_send_email($user),
    );
}

function user_linked_record_counts($userId) {
    $pdo = db();
    $userId = (int) $userId;

    $evals = (int) $pdo->query("SELECT COUNT(*) FROM evaluations WHERE updated_by = $userId OR (evaluated_by IS NOT NULL AND evaluated_by = $userId)")->fetchColumn();
    $calls = (int) $pdo->query("SELECT COUNT(*) FROM call_logs WHERE user_id = $userId")->fetchColumn();
    $callUpdates = (int) $pdo->query("SELECT COUNT(*) FROM applicants WHERE call_updated_by = $userId")->fetchColumn();
    $templates = (int) $pdo->query("SELECT COUNT(*) FROM email_templates WHERE created_by = $userId")->fetchColumn();
    $campaigns = (int) $pdo->query("SELECT COUNT(*) FROM email_campaigns WHERE created_by = $userId")->fetchColumn();
    $messages = (int) $pdo->query("SELECT COUNT(*) FROM email_messages WHERE created_by = $userId")->fetchColumn();

    $total = $evals + $calls + $callUpdates + $templates + $campaigns + $messages;

    return array(
        'total' => $total,
        'evaluations' => $evals,
        'calls' => $calls + $callUpdates,
        'emails' => $templates + $campaigns + $messages,
    );
}

