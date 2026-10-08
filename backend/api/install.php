<?php
// One-time setup: creates the first super admin. Refuses to run once any user exists.
// DELETE THIS FILE FROM THE SERVER AFTER USING IT.
require __DIR__ . '/_init.php';
header('Content-Type: text/html; charset=utf-8');

$hasUsers = (int) db()->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0;
$message = '';

if (!$hasUsers && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $username = trim(isset($_POST['username']) ? $_POST['username'] : '');
    $displayName = trim(isset($_POST['display_name']) ? $_POST['display_name'] : '');
    $password = isset($_POST['password']) ? $_POST['password'] : '';

    if (!preg_match('/^[A-Za-z0-9_.-]{3,64}$/', $username)) {
        $message = 'Username must be 3-64 characters: letters, digits, _ . -';
    } elseif (strlen($password) < 10) {
        $message = 'Password must be at least 10 characters.';
    } else {
        $stmt = db()->prepare("INSERT INTO users (username, display_name, password_hash, role) VALUES (?, ?, ?, 'super_admin')");
        $stmt->execute(array($username, $displayName !== '' ? $displayName : $username, password_hash($password, PASSWORD_DEFAULT)));
        $hasUsers = true;
        $message = 'Super admin created. Now DELETE api/install.php from the server.';
    }
}
?>
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Setup</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 420px; margin: 60px auto; padding: 0 16px;">
  <h1>Recruitment setup</h1>
  <?php if ($message): ?><p><strong><?php echo htmlspecialchars($message); ?></strong></p><?php endif; ?>
  <?php if ($hasUsers): ?>
    <p>Setup is already complete. Delete <code>api/install.php</code> from the server.</p>
  <?php else: ?>
    <form method="post">
      <p><label>Username<br><input name="username" required></label></p>
      <p><label>Display name<br><input name="display_name"></label></p>
      <p><label>Password (min 10 chars)<br><input name="password" type="password" required minlength="10"></label></p>
      <p><button type="submit">Create super admin</button></p>
    </form>
  <?php endif; ?>
</body>
</html>
