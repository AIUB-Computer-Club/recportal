<?php
// Creates a super admin, or resets an existing account's password and makes it super admin.
// Usage (over SSH):  php private/create-admin.php <username> [Display Name]
// Everything after the username is the display name, so quoting is optional
// (ssh strips quotes anyway: ssh -t host php .../create-admin.php admin Admin User).
// The password is read from the terminal (or stdin when piped).
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/bootstrap.php';

$username = isset($argv[1]) ? trim($argv[1]) : '';
$displayName = mb_substr(trim(implode(' ', array_slice($argv, 2))), 0, 100);
if (!preg_match('/^[A-Za-z0-9_.-]{3,64}$/', $username)) {
    fwrite(STDERR, "Usage: php create-admin.php <username> [\"Display Name\"]\n(username: 3-64 chars, letters/digits/_ . -)\n");
    exit(1);
}

$interactive = stream_isatty(STDIN);
$hideInput = $interactive && DIRECTORY_SEPARATOR === '/';
if ($interactive) fwrite(STDOUT, 'Password (min 10 chars): ');
if ($hideInput) shell_exec('stty -echo');
$password = rtrim((string) fgets(STDIN), "\r\n");
if ($hideInput) shell_exec('stty echo');
if ($interactive) fwrite(STDOUT, "\n");
if (strlen($password) < 10) {
    fwrite(STDERR, "Password must be at least 10 characters.\n");
    exit(1);
}

$pdo = db();
$hash = password_hash($password, PASSWORD_DEFAULT);
$existing = $pdo->prepare('SELECT id FROM users WHERE username = ?');
$existing->execute(array($username));
$id = $existing->fetchColumn();

if ($id) {
    $pdo->prepare("UPDATE users SET password_hash = ?, role = 'super_admin', active = 1 WHERE id = ?")->execute(array($hash, $id));
    if ($displayName !== '') {
        $pdo->prepare('UPDATE users SET display_name = ? WHERE id = ?')->execute(array($displayName, $id));
    }
    audit(null, null, null, 'cli_reset_admin', null, $username);
    echo "Updated '$username': new password, super admin, active.\n";
} else {
    $pdo->prepare("INSERT INTO users (username, display_name, password_hash, role) VALUES (?, ?, ?, 'super_admin')")
        ->execute(array($username, $displayName !== '' ? $displayName : $username, $hash));
    audit(null, null, null, 'cli_create_admin', null, $username);
    echo "Created super admin '$username'.\n";
}
