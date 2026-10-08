<?php
// Applies pending migrations/NNN_*.sql in order and records them in schema_migrations.
// Run on every deploy:  php private/migrate.php
// Rule: never edit a migration that has been deployed — add a new numbered file instead.
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/bootstrap.php';

$pdo = db();
$pdo->exec('CREATE TABLE IF NOT EXISTS schema_migrations (
    name VARCHAR(255) NOT NULL PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');

$applied = array_flip($pdo->query('SELECT name FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN));
$files = glob(__DIR__ . '/migrations/*.sql');
sort($files, SORT_STRING);

$count = 0;
foreach ($files as $file) {
    $name = basename($file);
    if (isset($applied[$name])) continue;

    echo "Applying $name ... ";
    // Statements end with ";" at the end of a line. MySQL DDL auto-commits, so a failing
    // migration stops here and must be fixed by a follow-up migration.
    $statements = preg_split('/;\s*(\r?\n|$)/', file_get_contents($file));
    foreach ($statements as $sql) {
        $lines = array_filter(preg_split('/\r?\n/', $sql), function ($line) {
            return trim($line) !== '' && strpos(ltrim($line), '--') !== 0;
        });
        if (!$lines) continue;
        $pdo->exec(implode("\n", $lines));
    }
    $pdo->prepare('INSERT INTO schema_migrations (name) VALUES (?)')->execute(array($name));
    echo "done\n";
    $count++;
}

echo $count ? "$count migration(s) applied.\n" : "Database is up to date.\n";
