<?php
// Removes test or old data. Run over SSH; it shows what it would remove and asks before deleting.
//
//   php private/cleanup.php --season="Fall 2026-27"   one season with all its applicants, evaluations,
//                                                      slots, calls and emails
//   php private/cleanup.php --all-seasons             every season (and everything in them)
//   php private/cleanup.php --templates               all email templates
//   php private/cleanup.php --activity                activity log and failed-login records
//   php private/cleanup.php --accounts --keep=admin1    all accounts except the ones listed (comma separated)
//   php private/cleanup.php --everything --keep=admin1  all of the above
//
// Add --yes to skip the confirmation (for scripts). Without it you must type DELETE.
// Accounts listed in --keep are never removed, and the last super admin is always kept.
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/bootstrap.php';

$opts = getopt('', array('season:', 'all-seasons', 'templates', 'activity', 'accounts', 'keep:', 'everything', 'yes', 'help'));
if (isset($opts['help']) || !array_intersect(array_keys($opts), array('season', 'all-seasons', 'templates', 'activity', 'accounts', 'everything'))) {
    // Print the usage block at the top of this file.
    preg_match('/^\/\/ Removes.*?\n(?!\/\/)/ms', file_get_contents(__FILE__), $m);
    fwrite(STDOUT, preg_replace('/^\/\/ ?/m', '', $m[0]));
    exit(isset($opts['help']) ? 0 : 1);
}

$pdo = db();
$everything = isset($opts['everything']);
$keep = isset($opts['keep']) ? array_filter(array_map('trim', explode(',', (string) $opts['keep']))) : array();
if ((isset($opts['accounts']) || $everything) && !$keep) {
    fwrite(STDERR, "--accounts needs --keep=<your username> so you are not locked out.\n");
    exit(1);
}

// ---- Work out what would be removed ----
$seasons = array();
if ($everything || isset($opts['all-seasons'])) {
    $seasons = $pdo->query('SELECT id, name FROM seasons ORDER BY id')->fetchAll();
} elseif (isset($opts['season'])) {
    $stmt = $pdo->prepare('SELECT id, name FROM seasons WHERE name = ?');
    $stmt->execute(array((string) $opts['season']));
    $seasons = $stmt->fetchAll();
    if (!$seasons) {
        fwrite(STDERR, "No season named \"{$opts['season']}\". Existing seasons:\n");
        foreach ($pdo->query('SELECT name FROM seasons ORDER BY id') as $row) fwrite(STDERR, "  - {$row['name']}\n");
        exit(1);
    }
}

$count = function ($sql, array $params = array()) use ($pdo) {
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return (int) $stmt->fetchColumn();
};

$plan = array();
foreach ($seasons as $s) {
    $id = (int) $s['id'];
    $plan[] = sprintf(
        'Season "%s": %d applicants, %d evaluations, %d slots, %d calls, %d emails',
        $s['name'],
        $count('SELECT COUNT(*) FROM applicants WHERE season_id = ?', array($id)),
        $count('SELECT COUNT(*) FROM evaluations WHERE season_id = ?', array($id)),
        $count('SELECT COUNT(*) FROM slots WHERE season_id = ?', array($id)),
        $count('SELECT COUNT(*) FROM call_logs WHERE season_id = ?', array($id)),
        $count('SELECT COUNT(*) FROM email_messages WHERE season_id = ?', array($id))
    );
}

$doTemplates = $everything || isset($opts['templates']);
if ($doTemplates) $plan[] = 'Email templates: ' . $count('SELECT COUNT(*) FROM email_templates');

$doActivity = $everything || isset($opts['activity']);
if ($doActivity) {
    $plan[] = 'Activity log entries: ' . $count('SELECT COUNT(*) FROM audit_log') . ', failed-login records: ' . $count('SELECT COUNT(*) FROM login_attempts');
}

$removeUsers = array();
if ($everything || isset($opts['accounts'])) {
    $users = $pdo->query('SELECT id, username, role FROM users ORDER BY id')->fetchAll();
    $known = array_column($users, 'username');
    foreach ($keep as $name) {
        if (!in_array($name, $known, true)) {
            fwrite(STDERR, "--keep: there is no account \"$name\". Accounts: " . implode(', ', $known) . "\n");
            exit(1);
        }
    }
    $removeUsers = array_values(array_filter($users, function ($u) use ($keep) {
        return !in_array($u['username'], $keep, true);
    }));
    $keptAdmins = array_filter($users, function ($u) use ($keep) {
        return $u['role'] === 'super_admin' && in_array($u['username'], $keep, true);
    });
    if (!$keptAdmins) {
        fwrite(STDERR, "Keep at least one super admin account (--keep=<super admin username>).\n");
        exit(1);
    }
    $plan[] = 'Accounts: ' . ($removeUsers ? implode(', ', array_column($removeUsers, 'username')) : 'none') . ' (keeping ' . implode(', ', $keep) . ')';
}

if (!$plan) {
    echo "Nothing to remove.\n";
    exit(0);
}

echo "This will permanently remove:\n";
foreach ($plan as $line) echo "  - $line\n";

if (!isset($opts['yes'])) {
    echo "\nType DELETE to continue: ";
    if (trim((string) fgets(STDIN)) !== 'DELETE') {
        echo "Cancelled. Nothing was changed.\n";
        exit(1);
    }
}

// ---- Apply ----
$pdo->beginTransaction();
foreach ($seasons as $s) {
    // Applicants, evaluations, slots, calls and emails go with the season (ON DELETE CASCADE).
    $pdo->prepare('DELETE FROM seasons WHERE id = ?')->execute(array($s['id']));
    $pdo->prepare('DELETE FROM audit_log WHERE season_id = ?')->execute(array($s['id']));
}
if ($doTemplates) $pdo->exec('DELETE FROM email_templates');
if ($removeUsers) {
    $delete = $pdo->prepare('DELETE FROM users WHERE id = ?');
    foreach ($removeUsers as $u) $delete->execute(array($u['id']));
}
if ($doActivity) {
    $pdo->exec('DELETE FROM audit_log');
    $pdo->exec('DELETE FROM login_attempts');
}
audit(null, null, null, 'cleanup', null, mb_substr(implode('; ', $plan), 0, 2000));
$pdo->commit();

// Sessions of removed accounts stop working at once (the account no longer exists); with --activity
// or --everything, all saved sessions are also cleared so everyone signs in fresh.
if ($doActivity) {
    foreach (glob(data_dir('sessions') . '/sess_*') ?: array() as $file) @unlink($file);
}

echo "Done.\n";
